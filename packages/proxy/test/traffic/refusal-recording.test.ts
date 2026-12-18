import { COMPLETION, EXCHANGE_KIND, EXCHANGE_PHASE, FAILED_HOP, FRAMING, PROXY_ERROR, RESPONSE_ORIGIN } from "@frevo/events";
import { beforeAll, describe, expect, it } from "vitest";
import { respondToRefusalsIn, type Refusal, type RefusalResponse } from "../../src/http/refusal.js";
import { STATUS_CODE } from "../../src/http/status.js";
import { recordRefusals } from "../../src/traffic/refusal-recording.js";
import { recordTraffic } from "../../src/traffic/traffic-recording.js";
import { buildRequest } from "../support/http-request.js";
import { TEST_LOCALE, untranslated } from "../support/language.js";
import { buildRefusal, REFUSED_CLIENT } from "../support/refusal.js";
import { silenceServerLogs } from "../support/tcp-server.js";
import { settingsRecordingTo, STARTED_AT, TrafficLog } from "../support/traffic.js";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const WAITED_MS = 500;
// Bem mais que o limite de 1 KiB da primeira linha.
const LONG_TARGET = "/" + "a".repeat(2_000);
const MAX_FIRST_LINE_BYTES = 1_024;

beforeAll(() => {
  silenceServerLogs();
});

// Recusa a requisição como a conexão faria, registrando no log devolvido.
function refuseRecording(overrides: Partial<Refusal> = {}): { log: TrafficLog; response: RefusalResponse } {
  const log = new TrafficLog();
  const response = recordRefusals(respondToRefusalsIn(TEST_LOCALE), settingsRecordingTo(log))(buildRefusal(overrides));
  return { log, response };
}

describe("recordRefusals", () => {
  it("registra a recusa como uma troca que começa e termina em seguida", () => {
    const { log } = refuseRecording();

    expect(log.phases()).toEqual([EXCHANGE_PHASE.STARTED, EXCHANGE_PHASE.FINISHED]);
  });

  it("devolve a resposta decorada com um X-Request-Id novo, o mesmo do evento", () => {
    const { log, response } = refuseRecording();

    expect(response.headers?.get("x-request-id")).toMatch(UUID);
    expect(log.finished().requestId).toBe(response.headers?.get("x-request-id"));
  });

  it("mantém o status e o corpo da resposta que decorou", () => {
    const { response } = refuseRecording();

    expect(response).toMatchObject({ status: STATUS_CODE.BAD_REQUEST, body: "Request line malformada\n" });
  });

  it("diz que a resposta veio da conexão, numa troca HTTP do cliente", () => {
    const { log } = refuseRecording();

    expect(log.started()).toMatchObject({
      kind: EXCHANGE_KIND.HTTP,
      client: { address: REFUSED_CLIENT.remoteAddress },
      attempts: [],
      response: { status: STATUS_CODE.BAD_REQUEST, reason: "Bad Request", origin: RESPONSE_ORIGIN.CONNECTION, framing: FRAMING.CONTENT_LENGTH },
    });
  });

  it("registra o erro como uma requisição inválida no salto entre o cliente e o frevo", () => {
    const { log } = refuseRecording({ error: { status: STATUS_CODE.REQUEST_TIMEOUT, message: untranslated("lenta") } });

    expect(log.finished().error).toEqual({
      type: PROXY_ERROR.HTTP_REQUEST_ERROR,
      origin: RESPONSE_ORIGIN.CONNECTION,
      hop: FAILED_HOP.CLIENT_FREVO,
      status: STATUS_CODE.REQUEST_TIMEOUT,
    });
  });

  it("registra a cabeça como a conexão a envia: o X-Request-Id, o tamanho do corpo e o fechamento da conexão", () => {
    const { log, response } = refuseRecording();

    expect(log.started().response.headers).toEqual([
      ["content-type", "text/plain; charset=utf-8"],
      ["x-request-id", response.headers?.get("x-request-id")],
      ["content-length", String(Buffer.byteLength(response.body))],
      ["connection", "close"],
    ]);
  });

  it("registra a porta de onde veio a conexão, quando o socket a tinha", () => {
    const { log } = refuseRecording({ connection: { ...REFUSED_CLIENT, remotePort: 52814 } });

    expect(log.started().client).toEqual({ address: REFUSED_CLIENT.remoteAddress, port: 52814 });
  });

  it("não tem a requisição, que não foi entendida, e sim o que chegou dela", () => {
    const { log } = refuseRecording({ received: Buffer.from("GET / HTTP/9.9\r\nHost: x\r\n\r\n") });

    expect(log.started().request).toBeUndefined();
    expect(log.started().received).toEqual({ firstLine: "GET / HTTP/9.9", bytes: 27 });
  });

  it("aceita a primeira linha terminada só em LF", () => {
    const { log } = refuseRecording({ received: Buffer.from("LIXO\nresto") });

    expect(log.started().received?.firstLine).toBe("LIXO");
  });

  it("guarda a primeira linha até onde chegou, quando ela não terminou", () => {
    const { log } = refuseRecording({ received: Buffer.from("GET /devag") });

    expect(log.started().received?.firstLine).toBe("GET /devag");
  });

  it("corta a primeira linha em 1 KiB, mas conta todos os bytes recebidos", () => {
    const received = Buffer.from(`GET ${LONG_TARGET} HTTP/1.1\r\n`);

    const { log } = refuseRecording({ received });

    expect(log.started().received).toEqual({ firstLine: received.subarray(0, MAX_FIRST_LINE_BYTES).toString(), bytes: received.length });
  });

  it("mostra legíveis os acentos da primeira linha", () => {
    const { log } = refuseRecording({ received: Buffer.from("GET /ação HTTP/1.1\r\n") });

    expect(log.started().received?.firstLine).toBe("GET /ação HTTP/1.1");
  });

  it("conta a troca desde o primeiro byte da requisição que ficou esperando", () => {
    const { log } = refuseRecording({ waitedMs: WAITED_MS });

    expect(log.started().startedAt).toBe(new Date(STARTED_AT.getTime() - WAITED_MS).toISOString());
    expect(log.finished().timings).toEqual({ firstByteMs: WAITED_MS, totalMs: WAITED_MS });
  });

  it("termina a troca inteira, com os bytes do corpo da resposta", () => {
    const { log } = refuseRecording();

    expect(log.finished().outcome).toEqual({ completion: COMPLETION.COMPLETE, bodyBytes: Buffer.byteLength("Request line malformada\n") });
  });

  it("não repete o id de uma troca atendida pelo handler, nas mesmas configurações", async () => {
    const log = new TrafficLog();
    const settings = settingsRecordingTo(log);

    await recordTraffic(async () => ({ status: STATUS_CODE.OK, body: "" }), settings)(buildRequest(), REFUSED_CLIENT);
    recordRefusals(respondToRefusalsIn(TEST_LOCALE), settings)(buildRefusal());

    expect(new Set(log.events.map(({ id }) => id)).size).toBe(2);
  });

  it("responde mesmo quando o registro falha", () => {
    const broken = {
      record: () => {
        throw new Error("receptor com defeito");
      },
    };

    const response = recordRefusals(respondToRefusalsIn(TEST_LOCALE), settingsRecordingTo(broken))(buildRefusal());

    expect(response.status).toBe(STATUS_CODE.BAD_REQUEST);
  });
});
