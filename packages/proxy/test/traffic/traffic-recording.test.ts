import { COMPLETION, EXCHANGE_KIND, EXCHANGE_PHASE, FAILED_HOP, FRAMING, FREVO_ERROR, RESPONSE_ORIGIN } from "@frevo/events";
import { Readable } from "node:stream";
import { beforeAll, describe, expect, it, vi } from "vitest";
import type { ConnectionInfo, RequestHandler } from "../../src/http/handler.js";
import { discardBody, type HandlerResponse, type HttpResponse, type OpenEndedBody, type ResponseBody } from "../../src/http/response.js";
import { MAX_REPLAY_BODY_BYTES, RequestArchive } from "../../src/traffic/request-archive.js";
import { recordTraffic } from "../../src/traffic/traffic-recording.js";
import { expectHttpResponse } from "../support/handler-response.js";
import { LogBook } from "../support/log-book.js";
import { buildRequest } from "../support/http-request.js";
import { ManualClock } from "../support/manual-clock.js";
import { expectOpenEndedBody, readBodyStream } from "../support/response-body.js";
import { silenceServerLogs } from "../support/tcp-server.js";
import { settingsRecordingTo, STARTED_AT, TrafficLog } from "../support/traffic.js";

// 192.0.2.0/24 é reservado para documentação e testes (RFC 5737).
const BROWSER: ConnectionInfo = { remoteAddress: "192.0.2.10" };
const GET_PAGE = buildRequest({ target: "/pagina?x=1", headers: { host: "localhost:8080", accept: "text/html" } });
// "olá" ocupa 4 bytes em UTF-8.
const GREETING = "olá";
const PIECES = ["data: um\n\n", "data: dois\n\n"];
const HANDLER_MS = 30;
const BODY_MS = 20;

beforeAll(() => {
  silenceServerLogs();
});

describe("recordTraffic", () => {
  it("dá à requisição um X-Request-Id, que chega ao handler e volta na resposta", async () => {
    const seen: (string | undefined)[] = [];
    const handle = recordTraffic(async (request) => {
      seen.push(request.headers.get("x-request-id"));
      return { status: 200, body: GREETING };
    }, settingsRecordingTo(new TrafficLog()));

    const response = await handle(GET_PAGE, BROWSER);

    expect(response.headers?.get("x-request-id")).toBe(seen[0]);
  });

  it("registra o início e o fim de uma resposta em memória, com o mesmo identificador", async () => {
    const log = new TrafficLog();

    const response = await recordTraffic(respondWith({ status: 200, body: GREETING }), settingsRecordingTo(log))(GET_PAGE, BROWSER);

    expect(log.phases()).toEqual([EXCHANGE_PHASE.STARTED, EXCHANGE_PHASE.FINISHED]);
    expect(log.events.map((event) => event.requestId)).toEqual([response.headers?.get("x-request-id"), response.headers?.get("x-request-id")]);
  });

  it("descreve a requisição como chegou, sem o X-Request-Id acrescentado pelo frevo", async () => {
    const log = new TrafficLog();

    await recordTraffic(respondWith({ status: 200, body: GREETING }), settingsRecordingTo(log))(GET_PAGE, BROWSER);

    expect(log.started()).toMatchObject({
      startedAt: STARTED_AT.toISOString(),
      client: { address: "192.0.2.10" },
      request: { method: "GET", target: "/pagina?x=1", version: "HTTP/1.1", headers: [["host", "localhost:8080"], ["accept", "text/html"]], bodyBytes: 0, replayable: true },
    });
  });

  it("descreve de onde veio a conexão, com a porta", async () => {
    const log = new TrafficLog();

    await recordTraffic(respondWith({ status: 200, body: GREETING }), settingsRecordingTo(log))(GET_PAGE, { ...BROWSER, remotePort: 52814 });

    expect(log.started().client).toEqual({ address: "192.0.2.10", port: 52814 });
  });

  it("conta quanto a requisição levou para chegar, como a conexão mediu", async () => {
    const log = new TrafficLog();

    await recordTraffic(respondWith({ status: 200, body: GREETING }), settingsRecordingTo(log))(GET_PAGE, { ...BROWSER, receiveMs: 7 });

    expect(log.started().timings.receiveMs).toBe(7);
  });

  it("descreve a cabeça como vai ao cliente, com o enquadramento e a conexão que a camada HTTP acrescenta", async () => {
    const log = new TrafficLog();

    const response = await recordTraffic(respondWith({ status: 200, body: GREETING }), settingsRecordingTo(log))(GET_PAGE, BROWSER);

    expect(log.started().response.headers).toEqual([
      ["content-type", "text/plain; charset=utf-8"],
      ["x-request-id", response.headers?.get("x-request-id")],
      ["content-length", "4"],
      ["connection", "keep-alive"],
    ]);
  });

  it("descreve a cabeça do 101 com os campos da troca de protocolo", async () => {
    const log = new TrafficLog();
    const accept = { protocol: "websocket", headers: new Map([["sec-websocket-accept", "abc"]]), takeOver: () => undefined };

    await recordTraffic(respondWith(accept), settingsRecordingTo(log))(GET_PAGE, BROWSER);

    expect(log.started().response.headers).toEqual(expect.arrayContaining([["sec-websocket-accept", "abc"], ["connection", "upgrade"], ["upgrade", "websocket"]]));
  });

  it("descreve a resposta com a origem padrão quando o handler não relata nada", async () => {
    const log = new TrafficLog();

    await recordTraffic(respondWith({ status: 200, body: GREETING }), settingsRecordingTo(log))(GET_PAGE, BROWSER);

    expect(log.started()).toMatchObject({
      kind: EXCHANGE_KIND.HTTP,
      attempts: [],
      response: { status: 200, reason: "OK", origin: RESPONSE_ORIGIN.APPLICATION, framing: FRAMING.CONTENT_LENGTH },
    });
  });

  it("conta em UTF-8 os bytes de um corpo em memória", async () => {
    const log = new TrafficLog();

    await recordTraffic(respondWith({ status: 200, body: GREETING }), settingsRecordingTo(log))(GET_PAGE, BROWSER);

    expect(log.finished().outcome).toEqual({ completion: COMPLETION.COMPLETE, bodyBytes: 4 });
  });

  it("mede pelo relógio monotônico a cabeça pronta e o fim do corpo", async () => {
    const log = new TrafficLog();
    const clock = new ManualClock();
    const handle = recordTraffic(async () => {
      clock.advance(HANDLER_MS);
      return { status: 200, body: streamOf(PIECES) };
    }, settingsRecordingTo(log, { clock }));

    const response = expectHttpResponse(await handle(GET_PAGE, BROWSER));
    clock.advance(BODY_MS);
    await readBodyStream(response.body);

    expect(log.finished().timings).toEqual({ firstByteMs: HANDLER_MS, totalMs: HANDLER_MS + BODY_MS });
  });

  it("registra o fim de um stream só quando o corpo termina de passar", async () => {
    const log = new TrafficLog();

    const response = await respondTracked(log, { status: 200, body: streamOf(PIECES) });
    expect(log.phases()).toEqual([EXCHANGE_PHASE.STARTED]);
    await readBodyStream(response.body);

    expect(log.finished()).toMatchObject({
      kind: EXCHANGE_KIND.STREAM,
      response: { framing: FRAMING.CHUNKED },
      outcome: { completion: COMPLETION.COMPLETE, bodyBytes: Buffer.byteLength(PIECES.join("")) },
    });
  });

  it("entrega o corpo do stream sem mudar nenhum byte", async () => {
    const response = await respondTracked(new TrafficLog(), { status: 200, body: streamOf(PIECES) });

    expect((await readBodyStream(response.body)).toString()).toBe(PIECES.join(""));
  });

  it("descreve o enquadramento até o fechamento para um cliente HTTP/1.0", async () => {
    const log = new TrafficLog();
    const request = buildRequest({ version: "HTTP/1.0" });

    await recordTraffic(respondWith({ status: 200, body: streamOf(PIECES) }), settingsRecordingTo(log))(request, BROWSER);

    expect(log.started().response.framing).toBe(FRAMING.CLOSE);
  });

  it("termina logo, sem bytes e sem enquadramento, a resposta a HEAD", async () => {
    const log = new TrafficLog();
    const request = buildRequest({ method: "HEAD", headers: { host: "localhost" } });

    await recordTraffic(respondWith({ status: 200, body: streamOf(PIECES) }), settingsRecordingTo(log))(request, BROWSER);

    expect(log.finished()).toMatchObject({ response: { framing: FRAMING.NONE }, outcome: { completion: COMPLETION.COMPLETE, bodyBytes: 0 } });
  });

  it("marca como interrompido, com o erro da aplicação, o corpo que falha no meio", async () => {
    const log = new TrafficLog();

    const response = await respondTracked(log, { status: 200, body: failingAfter(PIECES[0] ?? "") });
    await expect(readBodyStream(response.body)).rejects.toThrow("O arquivo deixou de ser lido");

    await vi.waitFor(() => expect(log.finished()).toMatchObject({
      outcome: { completion: COMPLETION.INTERRUPTED, bodyBytes: Buffer.byteLength(PIECES[0] ?? "") },
      error: { type: FREVO_ERROR.INTERNAL_ERROR, origin: RESPONSE_ORIGIN.APPLICATION, hop: FAILED_HOP.RESPONSE_BODY, status: 200 },
    }));
  });

  it("marca como abandonado o corpo que o cliente nem chegou a receber", async () => {
    const log = new TrafficLog();

    discardBody((await respondTracked(log, { status: 200, body: streamOf(PIECES) })).body);

    expect(log.finished().outcome).toEqual({ completion: COMPLETION.ABANDONED, bodyBytes: 0 });
  });

  it("marca como abandonado o corpo que deixa de ser lido no meio", async () => {
    const log = new TrafficLog();
    const response = await respondTracked(log, { status: 200, body: streamOf(PIECES) });

    await abandonAfterFirstPiece(response.body);

    await vi.waitFor(() => expect(log.finished().outcome?.completion).toBe(COMPLETION.ABANDONED));
  });

  it("encerra a fonte do corpo quando quem lê desiste: no proxy, é o que fecha a conexão com o backend", async () => {
    const source = Readable.from(PIECES.map((piece) => Buffer.from(piece)));
    const response = await respondTracked(new TrafficLog(), { status: 200, body: { open: () => source } });

    await abandonAfterFirstPiece(response.body);

    await vi.waitFor(() => expect(source.destroyed).toBe(true));
  });

  it("responde 500 à falha do handler, com o X-Request-Id", async () => {
    const handle = recordTraffic(() => Promise.reject(new Error("bug")), settingsRecordingTo(new TrafficLog()));

    const response = expectHttpResponse(await handle(GET_PAGE, BROWSER));

    expect([response.status, response.headers?.get("x-request-id")]).toEqual([500, expect.any(String)]);
  });

  it("registra a falha do handler como uma troca terminada num 500 do próprio frevo", async () => {
    const log = new TrafficLog();
    const handle = recordTraffic(() => Promise.reject(new Error("bug")), settingsRecordingTo(log));

    await handle(GET_PAGE, BROWSER);

    expect(log.phases()).toEqual([EXCHANGE_PHASE.STARTED, EXCHANGE_PHASE.FINISHED]);
    expect(log.finished()).toMatchObject({
      response: { status: 500, origin: RESPONSE_ORIGIN.APPLICATION },
      error: { type: FREVO_ERROR.INTERNAL_ERROR, origin: RESPONSE_ORIGIN.APPLICATION, hop: FAILED_HOP.FREVO, status: 500 },
    });
  });

  it("loga a falha do handler como erro, com o requestId e o stack trace", async () => {
    const logger = new LogBook();
    const handle = recordTraffic(() => Promise.reject(new Error("bug")), settingsRecordingTo(new TrafficLog(), { logger }));

    const response = expectHttpResponse(await handle(GET_PAGE, BROWSER));

    expect(logger.last()).toEqual({
      level: "error",
      message: "Falha ao atender a requisição",
      fields: { requestId: response.headers?.get("x-request-id"), error: "bug", stack: expect.stringContaining("Error: bug") },
    });
  });

  it("usa o que o handler relata: origem, backend, tentativas, requisição enviada, cabeça do backend e tempos", async () => {
    const log = new TrafficLog();
    const forwarded = { target: "/users", headers: [["host", "localhost:8080"]] as const };
    const fromBackend = { status: 201, reason: "Created", headers: [["keep-alive", "timeout=5"]] as const };
    const attempts = [{ backend: "localhost:3000", outcome: "responded" as const, connection: "new" as const }];
    const report = { origin: RESPONSE_ORIGIN.BACKEND, backend: "localhost:3000", attempts, forwarded, fromBackend, connectMs: 2, sentMs: 3 };

    await recordTraffic(respondWith({ status: 201, body: "", report }), settingsRecordingTo(log))(GET_PAGE, BROWSER);

    expect(log.started()).toMatchObject({
      backend: "localhost:3000",
      attempts,
      request: { forwarded },
      response: { origin: RESPONSE_ORIGIN.BACKEND, fromBackend },
      timings: { connectMs: 2, sentMs: 3 },
    });
  });

  it("não falha a requisição quando o registro falha", async () => {
    const failingRecorder = { record: () => { throw new Error("disco cheio"); } };

    const response = await recordTraffic(respondWith({ status: 200, body: GREETING }), settingsRecordingTo(failingRecorder))(GET_PAGE, BROWSER);

    expect(expectHttpResponse(response).status).toBe(200);
  });

  it("guarda a requisição como chegou, para repeti-la, pelo id da troca", async () => {
    const archive = new RequestArchive();

    await recordTraffic(respondWith({ status: 200, body: GREETING }), settingsRecordingTo(new TrafficLog(), { archive }))(GET_PAGE, BROWSER);

    expect(archive.find("1")).toMatchObject({ request: { method: "GET", target: "/pagina?x=1" }, clientAddress: "192.0.2.10" });
  });

  it("não guarda nem marca como repetível a requisição com corpo grande demais", async () => {
    const log = new TrafficLog();
    const archive = new RequestArchive();
    const upload = buildRequest({ method: "POST", headers: { host: "localhost:8080" }, body: "a".repeat(MAX_REPLAY_BODY_BYTES + 1) });

    await recordTraffic(respondWith({ status: 200, body: GREETING }), settingsRecordingTo(log, { archive }))(upload, BROWSER);

    expect(archive.find("1")).toBeUndefined();
    expect(log.started().request?.replayable).toBe(false);
  });

  it("numera as trocas na ordem em que chegam", async () => {
    const log = new TrafficLog();
    const handle = recordTraffic(respondWith({ status: 200, body: GREETING }), settingsRecordingTo(log));

    await handle(GET_PAGE, BROWSER);
    await handle(GET_PAGE, BROWSER);

    expect(log.events.map((event) => event.id)).toEqual(["1", "1", "2", "2"]);
  });
});

function respondWith(response: HandlerResponse): RequestHandler {
  return async () => response;
}

async function respondTracked(log: TrafficLog, response: HandlerResponse): Promise<HttpResponse> {
  return expectHttpResponse(await recordTraffic(respondWith(response), settingsRecordingTo(log))(GET_PAGE, BROWSER));
}

function streamOf(pieces: string[]): OpenEndedBody {
  return { open: () => Readable.from(pieces.map((piece) => Buffer.from(piece))) };
}

function failingAfter(piece: string): OpenEndedBody {
  async function* produce(): AsyncGenerator<Buffer> {
    yield Buffer.from(piece);
    throw new Error("O arquivo deixou de ser lido");
  }
  return { open: () => Readable.from(produce()) };
}

// Como quem escreve a resposta quando o cliente vai embora: para de ler e destrói o stream.
async function abandonAfterFirstPiece(body: ResponseBody): Promise<void> {
  for await (const _piece of expectOpenEndedBody(body).open()) {
    break;
  }
}
