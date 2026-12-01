import net from "node:net";
import { setTimeout as delay } from "node:timers/promises";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { CRLF, HEAD_TERMINATOR } from "../src/http/constants.js";
import { createHttpServer } from "../src/server.js";

// Porta 0 pede ao sistema operacional qualquer porta livre, evitando conflito com o servidor de desenvolvimento.
const ANY_FREE_PORT = 0;
const LOCALHOST = "127.0.0.1";
const NOT_FOUND_INDEX = -1;
// Pausa entre escritas para que cada pedaço tenda a chegar ao servidor em um evento "data" separado.
const DELAY_BETWEEN_WRITES_MS = 5;
const CONTENT_LENGTH_PATTERN = /content-length: (\d+)/i;
const STATUS_CODE_PATTERN = /^HTTP\/1\.1 (\d{3})/;
const HEALTH_REQUEST = rawRequest(["GET /health HTTP/1.1", "Host: localhost"]);

interface Conversation {
  responses: string[];
  closedByServer: boolean;
}

let server: net.Server;
let port: number;

beforeAll(async () => {
  silenceServerLogs();
  server = createHttpServer();
  port = await listenOnFreePort(server);
});

afterAll(async () => {
  await new Promise((resolve) => server.close(resolve));
});

describe("servidor HTTP via socket TCP real", () => {
  it("responde 200 em /health", async () => {
    const response = await sendRaw(HEALTH_REQUEST);

    expect(response.startsWith("HTTP/1.1 200 OK" + CRLF)).toBe(true);
    expect(response.endsWith(HEAD_TERMINATOR + "ok\n")).toBe(true);
  });

  it("responde 404 para rota desconhecida", async () => {
    const response = await sendRaw(rawRequest(["GET /nada HTTP/1.1", "Host: localhost"]));

    expect(response.startsWith("HTTP/1.1 404 Not Found" + CRLF)).toBe(true);
  });

  it("aceita requisição com corpo", async () => {
    const head = ["POST / HTTP/1.1", "Host: localhost", "Content-Length: 5"];
    const response = await sendRaw(rawRequest(head, "olá!"));

    expect(response.startsWith("HTTP/1.1 200 OK" + CRLF)).toBe(true);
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
      const notFoundRequest = rawRequest(["GET /nada HTTP/1.1"]);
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

  describe("com requisição malformada", () => {
    it("responde 400 com o motivo", async () => {
      const response = await sendRaw(rawRequest(["GET / HTTP/1.1", "Host : localhost"]));

      expect(response.startsWith("HTTP/1.1 400 Bad Request" + CRLF)).toBe(true);
      expect(response).toContain("Nome de cabeçalho inválido");
    });

    it("fecha a conexão e ignora o que vier depois da requisição inválida", async () => {
      const invalidRequest = rawRequest(["GET / HTTP/1.1", "Host : localhost"]);
      const pipelined = HEALTH_REQUEST.toString() + invalidRequest + HEALTH_REQUEST;

      const conversation = await converse([pipelined], 3);

      expect(statusCodesOf(conversation)).toEqual(["200", "400"]);
      expect(conversation.closedByServer).toBe(true);
    });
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

function rawRequest(headLines: string[], body = ""): Buffer {
  return Buffer.from(headLines.join(CRLF) + HEAD_TERMINATOR + body);
}

async function sendRaw(raw: Buffer): Promise<string> {
  const conversation = await converse([raw.toString()], 1);
  return conversation.responses[0] ?? "";
}

// Envia os pedaços e encerra a conexão depois de receber uma resposta por requisição enviada,
// a menos que o servidor feche antes: nesse caso, closedByServer indica isso.
function converse(pieces: string[], requestCount: number): Promise<Conversation> {
  return new Promise((resolve, reject) => {
    const conversation: Conversation = { responses: [], closedByServer: false };
    let received: Buffer = Buffer.alloc(0);
    const socket = net.connect(port, LOCALHOST, () => void writeSlowly(socket, pieces));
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

async function writeSlowly(socket: net.Socket, pieces: string[]): Promise<void> {
  for (const piece of pieces) {
    if (!socket.writable) {
      return;
    }
    socket.write(piece);
    await delay(DELAY_BETWEEN_WRITES_MS);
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

function statusCodesOf(conversation: Conversation): string[] {
  return conversation.responses.map((response) => STATUS_CODE_PATTERN.exec(response)?.[1] ?? "");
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
