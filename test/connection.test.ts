import net from "node:net";
import { Readable } from "node:stream";
import { setTimeout as delay } from "node:timers/promises";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { ConnectionTimeouts } from "../src/connection.js";
import { HEAD_TERMINATOR } from "../src/http/constants.js";
import type { HttpRequest } from "../src/http/request.js";
import type { HttpResponse } from "../src/http/response.js";
import { STATUS_CODE } from "../src/http/status.js";
import { createHttpServer } from "../src/server.js";

// Substitui as rotas da aplicação por handlers controlados pelo teste: falhar, demorar ou devolver
// um corpo defeituoso de propósito, o que as rotas reais nunca fazem.
const route = vi.hoisted(() => vi.fn<(request: HttpRequest) => Promise<HttpResponse>>());
vi.mock("../src/router.js", () => ({ route }));

const ANY_FREE_PORT = 0;
const LOCALHOST = "127.0.0.1";
const SLOW_HANDLER_MS = 50;
const SECOND_WRITE_DELAY_MS = 10;
const SHORT_TIMEOUTS: ConnectionTimeouts = { idleMs: 200, requestMs: 500 };
const HUGE_BODY_CHUNK_BYTES = 64 * 1024;
// Bem maior que o que os buffers do kernel e do Node aguentam: o envio trava se o cliente não ler.
const HUGE_BODY_CHUNK_COUNT = 1024;
const STALLED_CONNECTION_DEADLINE_MS = 2_000;
const RESPONSE_START_PATTERN = /(?=HTTP\/1\.1 \d{3})/;
const STATUS_CODE_PATTERN = /^HTTP\/1\.1 (\d{3})/;

let server: net.Server;
let port: number;

beforeAll(async () => {
  vi.spyOn(console, "log").mockImplementation(() => undefined);
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  server = createHttpServer();
  port = await listenOnFreePort(server);
});

afterAll(async () => {
  await closeServer(server);
});

afterEach(() => {
  route.mockReset();
});

describe("HttpConnection", () => {
  it("responde 500 quando o handler falha e continua atendendo na mesma conexão", async () => {
    route.mockRejectedValueOnce(new Error("falha no handler")).mockResolvedValueOnce(ok("depois da falha"));

    const responses = await exchange([requestTo("/falha") + requestTo("/segue", "close")]);

    expect(responses.map(statusOf)).toEqual(["500", "200"]);
    expect(responses[1]).toContain("depois da falha");
  });

  it("mantém a ordem das respostas quando a primeira demora mais que a segunda", async () => {
    route.mockImplementation(answerSlowlyFor("/lenta"));

    const responses = await exchange([requestTo("/lenta") + requestTo("/rapida", "close")]);

    expect(responses.map(bodyOf)).toEqual(["/lenta", "/rapida"]);
  });

  it("atende, em ordem, a requisição que chegou enquanto outra ainda estava sendo respondida", async () => {
    route.mockImplementation(answerSlowlyFor("/lenta"));

    const responses = await exchange([requestTo("/lenta"), requestTo("/chegou-depois", "close")], SECOND_WRITE_DELAY_MS);

    expect(responses.map(bodyOf)).toEqual(["/lenta", "/chegou-depois"]);
  });

  it("derruba a conexão quando o corpo tem menos bytes que o Content-Length anunciado", async () => {
    route.mockResolvedValue({ status: STATUS_CODE.OK, body: { length: 100, open: () => Readable.from([Buffer.from("só 10 b")]) } });

    const responses = await exchange([requestTo("/curto") + requestTo("/nunca-respondida")]);

    expect(responses).toHaveLength(1);
    expect(responses[0]).toContain("content-length: 100");
    expect(responses[0]?.endsWith("só 10 b")).toBe(true);
  });
});

describe("HttpConnection com timeouts", () => {
  let timeoutServer: net.Server;
  let timeoutPort: number;

  beforeAll(async () => {
    timeoutServer = createHttpServer(SHORT_TIMEOUTS);
    timeoutPort = await listenOnFreePort(timeoutServer);
  });

  afterAll(async () => {
    await closeServer(timeoutServer);
  });

  it("derruba a conexão do cliente que para de ler no meio de um download (slow read)", async () => {
    route.mockResolvedValue({ status: STATUS_CODE.OK, body: hugeStreamedBody() });
    const serverSideClosed = nextConnectionClosed(timeoutServer);

    const client = net.connect(timeoutPort, LOCALHOST, () => client.write(requestTo("/grande")));
    client.pause();

    await expect(withDeadline(serverSideClosed, STALLED_CONNECTION_DEADLINE_MS)).resolves.toBe("fechada");
    client.destroy();
  });
});

function ok(body: string): HttpResponse {
  return { status: STATUS_CODE.OK, body };
}

function answerSlowlyFor(slowTarget: string): (request: HttpRequest) => Promise<HttpResponse> {
  return async (request) => {
    if (request.target === slowTarget) {
      await delay(SLOW_HANDLER_MS);
    }
    return ok(request.target);
  };
}

function requestTo(target: string, connection = "keep-alive"): string {
  return `GET ${target} HTTP/1.1\r\nHost: localhost\r\nConnection: ${connection}\r\n\r\n`;
}

// Envia cada pedaço com uma pausa entre eles e devolve as respostas recebidas até o servidor fechar.
function exchange(pieces: string[], pauseMs = 0): Promise<string[]> {
  return new Promise((resolve, reject) => {
    let received = "";
    const socket = net.connect(port, LOCALHOST, async () => {
      for (const piece of pieces) {
        socket.write(piece);
        await delay(pauseMs);
      }
    });

    socket.on("data", (chunk: Buffer) => (received += chunk.toString()));
    socket.on("close", () => resolve(received.split(RESPONSE_START_PATTERN).filter(Boolean)));
    socket.on("error", reject);
  });
}

function statusOf(response: string): string {
  return STATUS_CODE_PATTERN.exec(response)?.[1] ?? "";
}

function bodyOf(response: string): string {
  return response.slice(response.indexOf(HEAD_TERMINATOR) + HEAD_TERMINATOR.length);
}

// Gera os pedaços sob demanda: o corpo inteiro nunca existe na memória do teste.
function hugeStreamedBody(): HttpResponse["body"] {
  function* chunks(): Generator<Buffer> {
    for (let index = 0; index < HUGE_BODY_CHUNK_COUNT; index++) {
      yield Buffer.alloc(HUGE_BODY_CHUNK_BYTES);
    }
  }
  return { length: HUGE_BODY_CHUNK_BYTES * HUGE_BODY_CHUNK_COUNT, open: () => Readable.from(chunks()) };
}

function nextConnectionClosed(target: net.Server): Promise<string> {
  return new Promise((resolve) => {
    target.once("connection", (socket) => socket.once("close", () => resolve("fechada")));
  });
}

async function withDeadline(promise: Promise<string>, deadlineMs: number): Promise<string> {
  return Promise.race([promise, delay(deadlineMs, "continua aberta")]);
}

function listenOnFreePort(target: net.Server): Promise<number> {
  return new Promise((resolve, reject) => {
    target.listen(ANY_FREE_PORT, LOCALHOST, () => {
      const address = target.address();
      if (address === null || typeof address === "string") {
        reject(new Error("O servidor não informou uma porta TCP"));
        return;
      }
      resolve(address.port);
    });
  });
}

function closeServer(target: net.Server): Promise<void> {
  return new Promise((resolve) => target.close(() => resolve()));
}
