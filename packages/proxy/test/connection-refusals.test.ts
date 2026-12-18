import type net from "node:net";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { ConnectionTimeouts } from "../src/connection.js";
import { respondToRefusalsIn, type RefusalHandler } from "../src/http/refusal.js";
import { STATUS_CODE } from "../src/http/status.js";
import { createApplicationRouter } from "../src/router.js";
import { createHttpServer } from "../src/server.js";
import type { Clock } from "../src/shared/clock.js";
import { TEST_LOCALE } from "./support/language.js";
import { receiveUntilClosed, sendRaw } from "./support/tcp-client.js";
import { closeServer, LOCALHOST, listenOnFreePort, silenceServerLogs } from "./support/tcp-server.js";

const route = createApplicationRouter(TEST_LOCALE);
const MALFORMED = "LIXO\r\n\r\n";
// Uma cabeça que nunca termina: só o prazo da requisição a barra.
const UNFINISHED = "GET /devagar HTTP/1.1\r\nHost: localhost\r\n";
const SHORT_TIMEOUTS: ConnectionTimeouts = { idleMs: 1_000, requestMs: 200 };
// O relógio diz que a requisição começou aos 1 000 ms e foi recusada aos 1 350 ms.
const DEADLINE_STARTED_MS = 1_000;
const WAITED_MS = 350;

const refuse = vi.fn<RefusalHandler>();
const clock = vi.fn<Clock>();

let server: net.Server;
let port: number;

beforeAll(async () => {
  silenceServerLogs();
  server = createHttpServer(route, { refuse, clock, timeouts: SHORT_TIMEOUTS });
  port = await listenOnFreePort(server);
});

afterAll(async () => {
  await closeServer(server);
});

afterEach(() => {
  refuse.mockReset();
  clock.mockReset();
});

describe("HttpConnection recusando requisições", () => {
  it("entrega a recusa a quem criou a conexão, com o erro, os bytes recebidos e o endereço", async () => {
    refuse.mockImplementation(respondToRefusalsIn(TEST_LOCALE));

    await sendRaw(port, Buffer.from(MALFORMED));

    expect(refuse).toHaveBeenCalledWith(
      expect.objectContaining({
        error: expect.objectContaining({ status: STATUS_CODE.BAD_REQUEST }),
        received: Buffer.from(MALFORMED),
        connection: { remoteAddress: LOCALHOST, remotePort: expect.any(Number) },
      }),
    );
  });

  it("envia a resposta que quem criou a conexão escolheu, e fecha", async () => {
    refuse.mockReturnValue({ status: STATUS_CODE.BAD_REQUEST, headers: new Map([["x-recusa", "sim"]]), body: "não\n" });

    const received = await sendRaw(port, Buffer.from(MALFORMED));

    expect(received).toMatch(/^HTTP\/1\.1 400 Bad Request\r\n[\s\S]*x-recusa: sim\r\n[\s\S]*\r\n\r\nnão\n$/i);
  });

  it("diz quanto a requisição lenta esperou, desde o primeiro byte, e o que chegou dela", async () => {
    refuse.mockImplementation(respondToRefusalsIn(TEST_LOCALE));
    clock.mockReturnValueOnce(DEADLINE_STARTED_MS).mockReturnValueOnce(DEADLINE_STARTED_MS + WAITED_MS);

    await receiveUntilClosed({ port, pieces: [UNFINISHED] });

    expect(refuse).toHaveBeenCalledWith(
      expect.objectContaining({
        error: expect.objectContaining({ status: STATUS_CODE.REQUEST_TIMEOUT }),
        received: Buffer.from(UNFINISHED),
        waitedMs: WAITED_MS,
      }),
    );
  });
});
