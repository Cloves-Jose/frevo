import type net from "node:net";
import { setTimeout as delay } from "node:timers/promises";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { ConnectionTimeouts } from "../src/connection.js";
import { CRLF } from "../src/http/constants.js";
import { MAX_BODY_BYTES, MAX_HEAD_BYTES } from "../src/http/limits.js";
import { createApplicationRouter } from "../src/router.js";
import { createHttpServer } from "../src/server.js";
import { HOST, rawRequest } from "./support/http-request.js";
import { statusOf } from "./support/http-response.js";
import { TEST_LOCALE } from "./support/language.js";
import { converse, rejectWithoutClosing, sendRaw, statusCodesOf } from "./support/tcp-client.js";
import { closeServer, connectionCount, listenOnFreePort, silenceServerLogs } from "./support/tcp-server.js";

const route = createApplicationRouter(TEST_LOCALE);
const HEALTH_REQUEST = rawRequest(["GET /health HTTP/1.1", HOST]);
const ONE_BYTE = 1;
const OVERSIZED_CONTENT_LENGTH = `Content-Length: ${MAX_BODY_BYTES + ONE_BYTE}`;
// Uma cabeça que ainda não terminou, mas já tem o tamanho máximo: não há como ela caber no limite.
const OVERSIZED_HEAD_START = ("GET / HTTP/1.1" + CRLF + "X-Padding: ").padEnd(MAX_HEAD_BYTES, "a");
const REFUSED_BODY_PIECE_BYTES = 64 * 1024;
const REFUSED_BODY_PIECE = "b".repeat(REFUSED_BODY_PIECE_BYTES);
// Curtos para que os testes não esperem os 5 s e 30 s de produção.
const SHORT_TIMEOUTS: ConnectionTimeouts = { idleMs: 200, requestMs: 500 };
// Abaixo do idleMs: cada byte reinicia o relógio de ociosidade, e só o prazo da requisição pode barrar o cliente.
const SLOWLORIS_PAUSE_MS = 50;
const NO_CONNECTIONS = 0;

let server: net.Server;
let port: number;

beforeAll(async () => {
  silenceServerLogs();
  server = createHttpServer(route, { locale: TEST_LOCALE });
  port = await listenOnFreePort(server);
});

afterAll(async () => {
  await closeServer(server);
});

describe("servidor HTTP recusando requisições", () => {
  describe("com requisição malformada", () => {
    it("responde 400 com o motivo", async () => {
      const response = await sendRaw(port, rawRequest(["GET / HTTP/1.1", "Host : localhost"]));

      expect(response.startsWith("HTTP/1.1 400 Bad Request" + CRLF)).toBe(true);
      expect(response).toContain("Nome de cabeçalho inválido");
    });

    it("responde 400 à requisição HTTP/1.1 sem Host", async () => {
      const response = await sendRaw(port, rawRequest(["GET / HTTP/1.1"]));

      expect(response.startsWith("HTTP/1.1 400 Bad Request" + CRLF)).toBe(true);
      expect(response).toContain("Host ausente");
    });

    it("fecha a conexão e ignora o que vier depois da requisição inválida", async () => {
      const invalidRequest = rawRequest(["GET / HTTP/1.1", "Host : localhost"]);
      const pipelined = HEALTH_REQUEST.toString() + invalidRequest + HEALTH_REQUEST;

      const conversation = await converse({ port, pieces: [pipelined], expectedResponses: 3 });

      expect(statusCodesOf(conversation)).toEqual(["200", "400"]);
      expect(conversation.closedByServer).toBe(true);
    });
  });

  describe("por limite ou por recurso não suportado", () => {
    it.each([
      { scenario: "corpo acima do limite", status: "413", raw: rawRequest(["POST / HTTP/1.1", HOST, OVERSIZED_CONTENT_LENGTH]) },
      { scenario: "cabeça acima do limite", status: "431", raw: Buffer.from(OVERSIZED_HEAD_START) },
      { scenario: "método não implementado", status: "501", raw: rawRequest(["TRACE / HTTP/1.1", HOST]) },
      {
        scenario: "codificação de transferência não suportada",
        status: "501",
        raw: rawRequest(["POST / HTTP/1.1", HOST, "Transfer-Encoding: gzip, chunked"]),
      },
      { scenario: "versão não suportada", status: "505", raw: rawRequest(["GET / HTTP/2.0"]) },
    ])("responde $status para $scenario e fecha a conexão", async ({ status, raw }) => {
      const conversation = await converse({ port, pieces: [raw.toString() + HEALTH_REQUEST], expectedResponses: 2 });

      expect(statusCodesOf(conversation)).toEqual([status]);
      expect(conversation.closedByServer).toBe(true);
    });

    // Fechar o socket com bytes não lidos faria o kernel enviar RST, e o cliente poderia perder o 413
    // (RFC 9112 §9.6). O servidor só encerra a escrita e descarta o que continua chegando.
    it("entrega o 413 mesmo com o cliente ainda enviando o corpo recusado", async () => {
      const head = rawRequest(["POST / HTTP/1.1", HOST, OVERSIZED_CONTENT_LENGTH]).toString();

      const conversation = await converse({ port, pieces: [head, REFUSED_BODY_PIECE, REFUSED_BODY_PIECE], expectedResponses: 1 });

      expect(statusCodesOf(conversation)).toEqual(["413"]);
    });
  });
});

describe("servidor HTTP com outro limite para o corpo", () => {
  const LIMIT_BYTES = 8;
  let limitedServer: net.Server;
  let limitedPort: number;

  beforeAll(async () => {
    limitedServer = createHttpServer(route, { maxBodyBytes: LIMIT_BYTES, locale: TEST_LOCALE });
    limitedPort = await listenOnFreePort(limitedServer);
  });

  afterAll(async () => {
    await closeServer(limitedServer);
  });

  it.each([
    { scenario: "pelo Content-Length", raw: rawRequest(["POST /echo HTTP/1.1", HOST, `Content-Length: ${LIMIT_BYTES + ONE_BYTE}`]) },
    { scenario: "num corpo chunked", raw: rawRequest(["POST /echo HTTP/1.1", HOST, "Transfer-Encoding: chunked"], "9" + CRLF) },
  ])("responde 413 acima dele, $scenario", async ({ raw }) => {
    const response = await sendRaw(limitedPort, raw);

    expect(statusOf(response)).toBe("413");
    expect(response).toContain(`limite de ${LIMIT_BYTES} bytes`);
  });
});

describe("servidor HTTP com timeouts", () => {
  let timeoutServer: net.Server;
  let timeoutPort: number;

  beforeAll(async () => {
    timeoutServer = createHttpServer(route, { timeouts: SHORT_TIMEOUTS, locale: TEST_LOCALE });
    timeoutPort = await listenOnFreePort(timeoutServer);
  });

  afterAll(async () => {
    await closeServer(timeoutServer);
  });

  it("fecha em silêncio a conexão ociosa entre requisições", async () => {
    const conversation = await converse({ port: timeoutPort, pieces: [HEALTH_REQUEST.toString()], expectedResponses: 2 });

    expect(statusCodesOf(conversation)).toEqual(["200"]);
    expect(conversation.closedByServer).toBe(true);
  });

  it("responde 408 à requisição que parou no meio", async () => {
    const halfRequest = HEALTH_REQUEST.subarray(0, HEALTH_REQUEST.length / 2).toString();

    const conversation = await converse({ port: timeoutPort, pieces: [halfRequest], expectedResponses: 2 });

    expect(statusCodesOf(conversation)).toEqual(["408"]);
    expect(conversation.closedByServer).toBe(true);
  });

  it("responde 408 ao cliente que envia aos poucos para escapar da ociosidade (slowloris)", async () => {
    const pieces = [...HEALTH_REQUEST.toString()];

    const conversation = await converse({ port: timeoutPort, pieces, expectedResponses: 2, pauseMs: SLOWLORIS_PAUSE_MS });

    expect(statusCodesOf(conversation)).toEqual(["408"]);
    expect(conversation.closedByServer).toBe(true);
  });

  it("libera a conexão do cliente que não fecha o lado dele depois de uma recusa", async () => {
    const client = await rejectWithoutClosing(timeoutPort, rawRequest(["GET / HTTP/1.1", "Host : localhost"]));

    await delay(SHORT_TIMEOUTS.idleMs * 2);

    expect(await connectionCount(timeoutServer)).toBe(NO_CONNECTIONS);
    client.destroy();
  });
});
