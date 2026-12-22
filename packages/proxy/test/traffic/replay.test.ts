import { COMPLETION, EXCHANGE_PHASE } from "@frevo/events";
import { Readable } from "node:stream";
import { describe, expect, it, vi } from "vitest";
import type { ConnectionInfo, RequestHandler } from "../../src/http/handler.js";
import type { HttpRequest } from "../../src/http/request.js";
import type { HttpResponse } from "../../src/http/response.js";
import { createReplayer, REPLAY_RESULT, type ReplayResult } from "../../src/traffic/replay.js";
import { RequestArchive } from "../../src/traffic/request-archive.js";
import { recordTraffic } from "../../src/traffic/traffic-recording.js";
import { buildRequest } from "../support/http-request.js";
import { settingsRecordingTo, TrafficLog } from "../support/traffic.js";

const BROWSER = { remoteAddress: "192.0.2.10", remotePort: 52814 };
const ORDER = buildRequest({
  method: "POST",
  target: "/orders?draft=1",
  headers: { host: "localhost:8080", authorization: "Bearer abc", "x-request-id": "front-123" },
  body: '{"item":1}',
});

// Um frevo de mentira: o handler é o mesmo para a requisição original e para a repetição.
function setUp(respond: (request: HttpRequest) => HttpResponse = () => ({ status: 201, body: "ok" })) {
  const log = new TrafficLog();
  const settings = settingsRecordingTo(log, { archive: new RequestArchive() });
  const seen: HttpRequest[] = [];
  const clients: ConnectionInfo[] = [];
  const handle: RequestHandler = async (request, connection) => {
    seen.push(request);
    clients.push(connection);
    return respond(request);
  };
  return { log, seen, clients, handle: recordTraffic(handle, settings), replay: createReplayer(handle, settings) };
}

function expectStarted(result: ReplayResult): string {
  if (result.kind !== REPLAY_RESULT.STARTED) {
    throw new Error(`Repetição não começou: ${result.kind}`);
  }
  return result.id;
}

describe("createReplayer", () => {
  it("envia de novo ao handler o método, o alvo, os cabeçalhos e o corpo", async () => {
    const { seen, handle, replay } = setUp();
    await handle(ORDER, BROWSER);

    replay("1");

    await vi.waitFor(() => expect(seen).toHaveLength(2));
    expect(seen[1]).toMatchObject({ method: "POST", target: "/orders?draft=1", body: Buffer.from('{"item":1}') });
    expect(seen[1]?.headers.get("authorization")).toBe("Bearer abc");
  });

  it("dá à repetição um X-Request-Id novo", async () => {
    const { seen, handle, replay } = setUp();
    await handle(ORDER, BROWSER);

    replay("1");

    await vi.waitFor(() => expect(seen).toHaveLength(2));
    expect(seen[1]?.headers.get("x-request-id")).not.toBe("front-123");
  });

  it("devolve o id da troca nova, que registra de qual troca é a repetição", async () => {
    const { log, handle, replay } = setUp();
    await handle(ORDER, BROWSER);

    const id = expectStarted(replay("1"));

    await vi.waitFor(() => expect(log.events.filter((event) => event.id === id)).toHaveLength(2));
    expect(log.finished()).toMatchObject({ id, replayOf: "1" });
  });

  it("envia a repetição como o cliente da original, que o limite de requisições e o X-Forwarded-For usam", async () => {
    const { clients, handle, replay } = setUp();
    await handle(ORDER, BROWSER);

    replay("1");

    await vi.waitFor(() => expect(clients).toHaveLength(2));
    expect(clients[1]).toEqual({ remoteAddress: "192.0.2.10" });
  });

  it("registra a repetição como vinda do cliente da original, sem a porta da conexão dele", async () => {
    const { log, handle, replay } = setUp();
    await handle(ORDER, BROWSER);

    replay("1");

    await vi.waitFor(() => expect(log.events).toHaveLength(4));
    expect(log.finished().client).toEqual({ address: "192.0.2.10" });
  });

  it("não marca como repetição a troca que chegou de um cliente", async () => {
    const { log, handle } = setUp();

    await handle(ORDER, BROWSER);

    expect(log.finished()).not.toHaveProperty("replayOf");
  });

  it("lê até o fim o corpo em stream da resposta, que ninguém vai ler", async () => {
    const { log, handle, replay } = setUp(() => ({ status: 200, body: { open: () => Readable.from([Buffer.from("um"), Buffer.from("dois")]) } }));
    await handle(buildRequest({ headers: { host: "localhost:8080" } }), BROWSER);

    replay("1");

    await vi.waitFor(() => expect(log.phases()).toEqual([EXCHANGE_PHASE.STARTED, EXCHANGE_PHASE.STARTED, EXCHANGE_PHASE.FINISHED]));
    expect(log.finished().outcome).toEqual({ completion: COMPLETION.COMPLETE, bodyBytes: 6 });
  });

  it("libera sem ler o corpo da resposta a HEAD", async () => {
    const discard = vi.fn();
    const { handle, replay } = setUp(() => ({ status: 200, body: { length: 10, open: () => Readable.from([]), discard } }));
    await handle(buildRequest({ method: "HEAD", headers: { host: "localhost:8080" } }), BROWSER);
    discard.mockClear();

    replay("1");

    await vi.waitFor(() => expect(discard).toHaveBeenCalled());
  });

  it("não conhece uma troca que não foi guardada", () => {
    const { seen, replay } = setUp();

    expect(replay("7")).toEqual({ kind: REPLAY_RESULT.MISSING });
    expect(seen).toHaveLength(0);
  });
});
