import { readFile } from "node:fs/promises";
import net from "node:net";
import { setTimeout as delay } from "node:timers/promises";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { ConnectionTimeouts } from "../src/connection.js";
import { CRLF, HEAD_TERMINATOR } from "../src/http/constants.js";
import { createHttpServer } from "../src/server.js";

// Porta 0 pede ao sistema operacional qualquer porta livre, evitando conflito com o servidor de desenvolvimento.
const ANY_FREE_PORT = 0;
const LOCALHOST = "127.0.0.1";
const NOT_FOUND_INDEX = -1;
// Pausa entre escritas para que cada pedaço tenda a chegar ao servidor em um evento "data" separado.
const DELAY_BETWEEN_WRITES_MS = 5;
const CONTENT_LENGTH_PATTERN = /content-length: (\d+)/i;
const CONNECTION_PATTERN = /connection: (\S+)/i;
const STATUS_CODE_PATTERN = /^HTTP\/1\.1 (\d{3})/;
const RESPONSE_START_PATTERN = /(?=HTTP\/1\.1 \d{3})/;
const HOST = "Host: localhost";
const HEALTH_REQUEST = rawRequest(["GET /health HTTP/1.1", HOST]);
// Os mesmos limites de src/http/request.ts.
const MAX_HEAD_BYTES = 16 * 1024;
const MAX_BODY_BYTES = 1024 * 1024;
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
const PUBLIC_INDEX = new URL("../public/index.html", import.meta.url);
const PUBLIC_STYLE = new URL("../public/style.css", import.meta.url);

interface Conversation {
  responses: string[];
  closedByServer: boolean;
}

interface ConversationOptions {
  targetPort: number;
  pauseMs: number;
}

let server: net.Server;
let port: number;

beforeAll(async () => {
  silenceServerLogs();
  server = createHttpServer();
  port = await listenOnFreePort(server);
});

afterAll(async () => {
  await closeServer(server);
});

describe("servidor HTTP via socket TCP real", () => {
  it("responde 200 em /health", async () => {
    const response = await sendRaw(HEALTH_REQUEST);

    expect(response.startsWith("HTTP/1.1 200 OK" + CRLF)).toBe(true);
    expect(response.endsWith(HEAD_TERMINATOR + "ok\n")).toBe(true);
  });

  it("responde 404 para rota desconhecida", async () => {
    const response = await sendRaw(rawRequest(["GET /nada HTTP/1.1", HOST]));

    expect(response.startsWith("HTTP/1.1 404 Not Found" + CRLF)).toBe(true);
  });

  it("lê o corpo da requisição e o entrega à rota", async () => {
    const head = ["POST /echo HTTP/1.1", HOST, "Content-Length: 5"];
    const response = await sendRaw(rawRequest(head, "olá!"));

    expect(response.startsWith("HTTP/1.1 200 OK" + CRLF)).toBe(true);
    expect(response.endsWith(HEAD_TERMINATOR + "olá!")).toBe(true);
  });

  it("entrega à rota o parâmetro do caminho e a query", async () => {
    const response = await sendRaw(rawRequest(["GET /greet/Jos%C3%A9?lang=en HTTP/1.1", HOST]));

    expect(response.endsWith(HEAD_TERMINATOR + "Hello, José\n")).toBe(true);
  });

  it("responde 405 com Allow e mantém a conexão, pois a requisição em si era válida", async () => {
    const conversation = await converse([rawRequest(["POST /health HTTP/1.1", HOST]).toString() + HEALTH_REQUEST], 2);

    expect(statusCodesOf(conversation)).toEqual(["405", "200"]);
    expect(conversation.responses[0]).toContain("allow: GET, HEAD" + CRLF);
  });

  it("continua atendendo depois que um cliente desconecta abruptamente", async () => {
    await connectAndReset();

    const response = await sendRaw(HEALTH_REQUEST);

    expect(response.startsWith("HTTP/1.1 200 OK" + CRLF)).toBe(true);
  });

  describe("com bytes chegando em pedaços arbitrários", () => {
    it("monta a requisição enviada byte a byte", async () => {
      const conversation = await converse([...HEALTH_REQUEST.toString()], 1);

      expect(statusCodesOf(conversation)).toEqual(["200"]);
    });

    it("responde em ordem a várias requisições enviadas de uma vez (pipelining)", async () => {
      const notFoundRequest = rawRequest(["GET /nada HTTP/1.1", HOST]);
      const pipelined = HEALTH_REQUEST.toString() + notFoundRequest + HEALTH_REQUEST;

      const conversation = await converse([pipelined], 3);

      expect(statusCodesOf(conversation)).toEqual(["200", "404", "200"]);
    });

    it("completa a requisição cortada entre dois envios", async () => {
      const middle = HEALTH_REQUEST.length / 2;
      const firstPiece = HEALTH_REQUEST.toString() + HEALTH_REQUEST.subarray(0, middle).toString();

      const conversation = await converse([firstPiece, HEALTH_REQUEST.subarray(middle).toString()], 2);

      expect(statusCodesOf(conversation)).toEqual(["200", "200"]);
    });
  });

  describe("com conexão persistente (keep-alive)", () => {
    it("mantém a conexão HTTP/1.1 aberta entre requisições enviadas em momentos diferentes", async () => {
      const conversation = await converse([HEALTH_REQUEST.toString(), HEALTH_REQUEST.toString()], 2);

      expect(statusCodesOf(conversation)).toEqual(["200", "200"]);
      expect(connectionHeadersOf(conversation)).toEqual(["keep-alive", "keep-alive"]);
      expect(conversation.closedByServer).toBe(false);
    });

    it("fecha a conexão depois de responder a Connection: close e ignora o que vier depois", async () => {
      const closeRequest = rawRequest(["GET /health HTTP/1.1", HOST, "Connection: close"]);

      const conversation = await converse([closeRequest.toString() + HEALTH_REQUEST], 2);

      expect(statusCodesOf(conversation)).toEqual(["200"]);
      expect(connectionHeadersOf(conversation)).toEqual(["close"]);
      expect(conversation.closedByServer).toBe(true);
    });

    it("fecha a conexão depois de responder a HTTP/1.0 sem keep-alive", async () => {
      const legacyRequest = rawRequest(["GET /health HTTP/1.0"]);

      const conversation = await converse([legacyRequest.toString() + legacyRequest], 2);

      expect(connectionHeadersOf(conversation)).toEqual(["close"]);
      expect(conversation.closedByServer).toBe(true);
    });

    it("mantém a conexão HTTP/1.0 que pede keep-alive", async () => {
      const legacyKeepAlive = rawRequest(["GET /health HTTP/1.0", "Connection: keep-alive"]).toString();

      const conversation = await converse([legacyKeepAlive, legacyKeepAlive], 2);

      expect(connectionHeadersOf(conversation)).toEqual(["keep-alive", "keep-alive"]);
      expect(conversation.closedByServer).toBe(false);
    });
  });

  describe("com arquivos estáticos", () => {
    it("serve o arquivo da pasta public/ inteiro, com o Content-Type da extensão", async () => {
      const received = await receiveUntilClosed(rawRequest(["GET /static/index.html HTTP/1.1", HOST, "Connection: close"]));

      expect(received).toContain("content-type: text/html; charset=utf-8" + CRLF);
      expect(received.endsWith(HEAD_TERMINATOR + (await readFile(PUBLIC_INDEX, "utf8")))).toBe(true);
    });

    it("responde a HEAD de um arquivo sem enviar o conteúdo", async () => {
      const received = await receiveUntilClosed(rawRequest(["HEAD /static/style.css HTTP/1.1", HOST, "Connection: close"]));

      expect(received).toContain(`content-length: ${(await readFile(PUBLIC_STYLE)).length}` + CRLF);
      expect(received.endsWith(HEAD_TERMINATOR)).toBe(true);
    });

    it("serve vários arquivos em sequência na mesma conexão, como um navegador carregando uma página", async () => {
      const pipelined = ["/static/index.html", "/static/style.css", "/health"]
        .map((target) => rawRequest([`GET ${target} HTTP/1.1`, HOST]).toString())
        .join("");

      const conversation = await converse([pipelined], 3);

      expect(statusCodesOf(conversation)).toEqual(["200", "200", "200"]);
      expect(conversation.closedByServer).toBe(false);
    });

    it("não serve nada de fora da pasta public/", async () => {
      const response = await sendRaw(rawRequest(["GET /static/..%2F..%2Fpackage.json HTTP/1.1", HOST]));

      expect(response.startsWith("HTTP/1.1 404 Not Found" + CRLF)).toBe(true);
    });
  });

  describe("com HEAD", () => {
    it("responde só com a cabeça, informando o tamanho que o corpo teria", async () => {
      const received = await receiveUntilClosed(rawRequest(["HEAD /health HTTP/1.1", HOST, "Connection: close"]));

      expect(received.startsWith("HTTP/1.1 200 OK" + CRLF)).toBe(true);
      expect(received).toContain("content-length: 3");
      expect(received.endsWith(HEAD_TERMINATOR)).toBe(true);
    });

    it("não deixa bytes que se misturem com a resposta seguinte na mesma conexão", async () => {
      const headRequest = rawRequest(["HEAD /health HTTP/1.1", HOST]);
      const closingGet = rawRequest(["GET /health HTTP/1.1", HOST, "Connection: close"]);

      const received = await receiveUntilClosed(Buffer.concat([headRequest, closingGet]));
      const [headResponse = "", getResponse = ""] = received.split(RESPONSE_START_PATTERN);

      expect(headResponse.endsWith(HEAD_TERMINATOR)).toBe(true);
      expect(getResponse.endsWith(HEAD_TERMINATOR + "ok\n")).toBe(true);
    });
  });

  describe("com requisição malformada", () => {
    it("responde 400 com o motivo", async () => {
      const response = await sendRaw(rawRequest(["GET / HTTP/1.1", "Host : localhost"]));

      expect(response.startsWith("HTTP/1.1 400 Bad Request" + CRLF)).toBe(true);
      expect(response).toContain("Nome de cabeçalho inválido");
    });

    it("responde 400 à requisição HTTP/1.1 sem Host", async () => {
      const response = await sendRaw(rawRequest(["GET / HTTP/1.1"]));

      expect(response.startsWith("HTTP/1.1 400 Bad Request" + CRLF)).toBe(true);
      expect(response).toContain("Host ausente");
    });

    it("fecha a conexão e ignora o que vier depois da requisição inválida", async () => {
      const invalidRequest = rawRequest(["GET / HTTP/1.1", "Host : localhost"]);
      const pipelined = HEALTH_REQUEST.toString() + invalidRequest + HEALTH_REQUEST;

      const conversation = await converse([pipelined], 3);

      expect(statusCodesOf(conversation)).toEqual(["200", "400"]);
      expect(conversation.closedByServer).toBe(true);
    });
  });

  describe("com requisição recusada por limite ou por recurso não suportado", () => {
    it.each([
      { scenario: "corpo acima do limite", status: "413", raw: rawRequest(["POST / HTTP/1.1", HOST, OVERSIZED_CONTENT_LENGTH]) },
      { scenario: "cabeça acima do limite", status: "431", raw: Buffer.from(OVERSIZED_HEAD_START) },
      { scenario: "método não implementado", status: "501", raw: rawRequest(["DELETE / HTTP/1.1", HOST]) },
      {
        scenario: "Transfer-Encoding",
        status: "501",
        raw: rawRequest(["POST / HTTP/1.1", HOST, "Transfer-Encoding: chunked"]),
      },
      { scenario: "versão não suportada", status: "505", raw: rawRequest(["GET / HTTP/2.0"]) },
    ])("responde $status para $scenario e fecha a conexão", async ({ status, raw }) => {
      const conversation = await converse([raw.toString() + HEALTH_REQUEST], 2);

      expect(statusCodesOf(conversation)).toEqual([status]);
      expect(conversation.closedByServer).toBe(true);
    });

    // Fechar o socket com bytes não lidos faria o kernel enviar RST, e o cliente poderia perder o 413
    // (RFC 9112 §9.6). O servidor só encerra a escrita e descarta o que continua chegando.
    it("entrega o 413 mesmo com o cliente ainda enviando o corpo recusado", async () => {
      const head = rawRequest(["POST / HTTP/1.1", HOST, OVERSIZED_CONTENT_LENGTH]).toString();

      const conversation = await converse([head, REFUSED_BODY_PIECE, REFUSED_BODY_PIECE], 1);

      expect(statusCodesOf(conversation)).toEqual(["413"]);
    });
  });
});

describe("servidor HTTP com timeouts", () => {
  let timeoutServer: net.Server;
  let timeoutPort: number;

  beforeAll(async () => {
    timeoutServer = createHttpServer(SHORT_TIMEOUTS);
    timeoutPort = await listenOnFreePort(timeoutServer);
  });

  afterAll(async () => {
    await closeServer(timeoutServer);
  });

  it("fecha em silêncio a conexão ociosa entre requisições", async () => {
    const conversation = await converse([HEALTH_REQUEST.toString()], 2, { targetPort: timeoutPort });

    expect(statusCodesOf(conversation)).toEqual(["200"]);
    expect(conversation.closedByServer).toBe(true);
  });

  it("responde 408 à requisição que parou no meio", async () => {
    const halfRequest = HEALTH_REQUEST.subarray(0, HEALTH_REQUEST.length / 2).toString();

    const conversation = await converse([halfRequest], 2, { targetPort: timeoutPort });

    expect(statusCodesOf(conversation)).toEqual(["408"]);
    expect(conversation.closedByServer).toBe(true);
  });

  it("responde 408 ao cliente que envia aos poucos para escapar da ociosidade (slowloris)", async () => {
    const pieces = [...HEALTH_REQUEST.toString()];

    const conversation = await converse(pieces, 2, { targetPort: timeoutPort, pauseMs: SLOWLORIS_PAUSE_MS });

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

function silenceServerLogs(): void {
  vi.spyOn(console, "log").mockImplementation(() => undefined);
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
  vi.spyOn(console, "error").mockImplementation(() => undefined);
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

function rawRequest(headLines: string[], body = ""): Buffer {
  return Buffer.from(headLines.join(CRLF) + HEAD_TERMINATOR + body);
}

async function sendRaw(raw: Buffer): Promise<string> {
  const conversation = await converse([raw.toString()], 1);
  return conversation.responses[0] ?? "";
}

// Envia os pedaços e encerra a conexão depois de receber uma resposta por requisição esperada,
// a menos que o servidor feche antes: nesse caso, closedByServer indica isso.
function converse(pieces: string[], requestCount: number, options: Partial<ConversationOptions> = {}): Promise<Conversation> {
  const { targetPort = port, pauseMs = DELAY_BETWEEN_WRITES_MS } = options;
  return new Promise((resolve, reject) => {
    const conversation: Conversation = { responses: [], closedByServer: false };
    let received: Buffer = Buffer.alloc(0);
    const socket = net.connect(targetPort, LOCALHOST, () => void writeSlowly(socket, pieces, pauseMs));
    socket.setNoDelay(true);

    socket.on("data", (chunk: Buffer) => {
      received = collectResponses(Buffer.concat([received, chunk]), conversation.responses);
      if (conversation.responses.length === requestCount) {
        socket.end();
      }
    });
    socket.on("end", () => (conversation.closedByServer = conversation.responses.length < requestCount));
    socket.on("close", () => resolve(conversation));
    socket.on("error", reject);
  });
}

async function writeSlowly(socket: net.Socket, pieces: string[], pauseMs: number): Promise<void> {
  for (const piece of pieces) {
    if (!socket.writable) {
      return;
    }
    socket.write(piece);
    await delay(pauseMs);
  }
}

function collectResponses(buffer: Buffer, responses: string[]): Buffer {
  let remaining = buffer;
  let length = completeResponseLength(remaining);

  while (length !== undefined) {
    responses.push(remaining.subarray(0, length).toString());
    remaining = remaining.subarray(length);
    length = completeResponseLength(remaining);
  }

  return remaining;
}

function completeResponseLength(buffer: Buffer): number | undefined {
  const headEnd = buffer.indexOf(HEAD_TERMINATOR);
  if (headEnd === NOT_FOUND_INDEX) {
    return undefined;
  }

  const contentLength = CONTENT_LENGTH_PATTERN.exec(buffer.subarray(0, headEnd).toString())?.[1];
  if (contentLength === undefined) {
    return undefined;
  }

  const responseLength = headEnd + HEAD_TERMINATOR.length + Number(contentLength);
  return buffer.length >= responseLength ? responseLength : undefined;
}

// A resposta a HEAD anuncia um Content-Length sem trazer o corpo, então o converse não saberia
// onde ela termina; aqui o cliente simplesmente guarda tudo até o servidor fechar.
function receiveUntilClosed(raw: Buffer): Promise<string> {
  return new Promise((resolve, reject) => {
    let received = "";
    const socket = net.connect(port, LOCALHOST, () => socket.write(raw));

    socket.on("data", (chunk: Buffer) => (received += chunk.toString()));
    socket.on("close", () => resolve(received));
    socket.on("error", reject);
  });
}

function statusCodesOf(conversation: Conversation): string[] {
  return conversation.responses.map((response) => STATUS_CODE_PATTERN.exec(response)?.[1] ?? "");
}

function connectionHeadersOf(conversation: Conversation): string[] {
  return conversation.responses.map((response) => CONNECTION_PATTERN.exec(response)?.[1] ?? "");
}

// Envia um RST em vez do FIN normal: do lado do servidor, isso vira um ECONNRESET no evento "error".
function connectAndReset(): Promise<void> {
  return new Promise((resolve, reject) => {
    const socket = net.connect(port, LOCALHOST, () => {
      socket.resetAndDestroy();
      resolve();
    });
    socket.on("error", reject);
  });
}

// Com allowHalfOpen, o cliente recebe o FIN do servidor e não fecha o lado dele, como um cliente
// descuidado; quem precisa liberar a conexão é o servidor.
function rejectWithoutClosing(targetPort: number, raw: Buffer): Promise<net.Socket> {
  return new Promise((resolve, reject) => {
    const socket = net.connect({ port: targetPort, host: LOCALHOST, allowHalfOpen: true }, () => socket.write(raw));

    // Sem consumir os dados, o stream fica pausado e o Node nunca emite "end".
    socket.resume();
    socket.on("end", () => resolve(socket));
    socket.on("error", reject);
  });
}

function connectionCount(target: net.Server): Promise<number> {
  return new Promise((resolve, reject) => {
    target.getConnections((error, count) => (error ? reject(error) : resolve(count)));
  });
}
