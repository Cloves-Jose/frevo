import net from "node:net";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { CRLF, HEAD_TERMINATOR } from "../src/http/constants.js";
import { createHttpServer } from "../src/server.js";

// Porta 0 pede ao sistema operacional qualquer porta livre, evitando conflito com o servidor de desenvolvimento.
const ANY_FREE_PORT = 0;
const LOCALHOST = "127.0.0.1";
const NOT_FOUND_INDEX = -1;
const CONTENT_LENGTH_PATTERN = /content-length: (\d+)/i;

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
    const response = await sendRaw(rawRequest(["GET /health HTTP/1.1", "Host: localhost"]));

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

  it("responde 400 com o motivo para requisição malformada", async () => {
    const response = await sendRaw(rawRequest(["GET / HTTP/1.1", "Host : localhost"]));

    expect(response.startsWith("HTTP/1.1 400 Bad Request" + CRLF)).toBe(true);
    expect(response).toContain("Nome de cabeçalho inválido");
  });

  it("continua atendendo depois que um cliente desconecta abruptamente", async () => {
    await connectAndReset();

    const response = await sendRaw(rawRequest(["GET /health HTTP/1.1", "Host: localhost"]));

    expect(response.startsWith("HTTP/1.1 200 OK" + CRLF)).toBe(true);
  });

  it.todo("aceita requisição fragmentada em vários eventos data (Etapa 3)");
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

function rawRequest(headLines: string[], body = ""): string {
  return headLines.join(CRLF) + HEAD_TERMINATOR + body;
}

function sendRaw(raw: string): Promise<string> {
  return new Promise((resolve, reject) => {
    let received = Buffer.alloc(0);
    const socket = net.connect(port, LOCALHOST, () => socket.write(raw));

    socket.on("data", (chunk: Buffer) => {
      received = Buffer.concat([received, chunk]);
      if (isCompleteResponse(received)) {
        socket.end();
        resolve(received.toString());
      }
    });
    socket.on("error", reject);
  });
}

// O TCP pode entregar a resposta em vários pedaços; ela só está completa quando o corpo atinge o Content-Length.
function isCompleteResponse(received: Buffer): boolean {
  const headEnd = received.indexOf(HEAD_TERMINATOR);
  const contentLength = CONTENT_LENGTH_PATTERN.exec(received.toString())?.[1];
  if (headEnd === NOT_FOUND_INDEX || contentLength === undefined) {
    return false;
  }

  const bodyLength = received.length - (headEnd + HEAD_TERMINATOR.length);
  return bodyLength >= Number(contentLength);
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
