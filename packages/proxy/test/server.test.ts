import { readFile } from "node:fs/promises";
import net from "node:net";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { CRLF, HEAD_TERMINATOR } from "../src/http/constants.js";
import { createApplicationRouter } from "../src/router.js";
import { createHttpServer, trackOpenConnections } from "../src/server.js";
import { serializeChunk, serializeChunkedBody } from "./support/chunked.js";
import { HOST, rawRequest } from "./support/http-request.js";
import { splitResponses } from "./support/http-response.js";
import { TEST_LOCALE } from "./support/language.js";
import { connectAndReset, converse, receiveUntilClosed, sendRaw, statusCodesOf, type Conversation } from "./support/tcp-client.js";
import { closeServer, listenOnFreePort, LOCALHOST, silenceServerLogs } from "./support/tcp-server.js";

const route = createApplicationRouter(TEST_LOCALE);
const CONNECTION_PATTERN = /connection: (\S+)/i;
const HEALTH_REQUEST = rawRequest(["GET /health HTTP/1.1", HOST]);
const CHUNKED_ECHO_HEAD = rawRequest(["POST /echo HTTP/1.1", HOST, "Transfer-Encoding: chunked"]).toString();
const PUBLIC_INDEX = new URL("../public/index.html", import.meta.url);
const PUBLIC_STYLE = new URL("../public/style.css", import.meta.url);

let server: net.Server;
let port: number;

beforeAll(async () => {
  silenceServerLogs();
  server = createHttpServer(route);
  port = await listenOnFreePort(server);
});

afterAll(async () => {
  await closeServer(server);
});

describe("servidor HTTP via socket TCP real", () => {
  it("responde 200 em /health", async () => {
    const response = await sendRaw(port, HEALTH_REQUEST);

    expect(response.startsWith("HTTP/1.1 200 OK" + CRLF)).toBe(true);
    expect(response.endsWith(HEAD_TERMINATOR + "ok\n")).toBe(true);
  });

  it("envia o corpo sem esperar a confirmação da cabeça", async () => {
    const setNoDelay = vi.fn();
    server.prependOnceListener("connection", (socket) => vi.spyOn(socket, "setNoDelay").mockImplementation(setNoDelay));

    await sendRaw(port, HEALTH_REQUEST);

    expect(setNoDelay).toHaveBeenCalledExactlyOnceWith(true);
  });

  it("responde 404 para rota desconhecida", async () => {
    const response = await sendRaw(port, rawRequest(["GET /nada HTTP/1.1", HOST]));

    expect(response.startsWith("HTTP/1.1 404 Not Found" + CRLF)).toBe(true);
  });

  it("lê o corpo da requisição e o entrega à rota", async () => {
    const head = ["POST /echo HTTP/1.1", HOST, "Content-Length: 5"];
    const response = await sendRaw(port, rawRequest(head, "olá!"));

    expect(response.startsWith("HTTP/1.1 200 OK" + CRLF)).toBe(true);
    expect(response.endsWith(HEAD_TERMINATOR + "olá!")).toBe(true);
  });

  it("entrega à rota o parâmetro do caminho e a query", async () => {
    const response = await sendRaw(port, rawRequest(["GET /greet/Jos%C3%A9?lang=en HTTP/1.1", HOST]));

    expect(response.endsWith(HEAD_TERMINATOR + "Hello, José\n")).toBe(true);
  });

  it("responde 405 com Allow e mantém a conexão, pois a requisição em si era válida", async () => {
    const pieces = [rawRequest(["POST /health HTTP/1.1", HOST]).toString() + HEALTH_REQUEST];
    const conversation = await converse({ port, pieces, expectedResponses: 2 });

    expect(statusCodesOf(conversation)).toEqual(["405", "200"]);
    expect(conversation.responses[0]).toContain("allow: GET, HEAD" + CRLF);
  });

  it("continua atendendo depois que um cliente desconecta abruptamente", async () => {
    await connectAndReset(port);

    const response = await sendRaw(port, HEALTH_REQUEST);

    expect(response.startsWith("HTTP/1.1 200 OK" + CRLF)).toBe(true);
  });

  describe("com bytes chegando em pedaços arbitrários", () => {
    it("monta a requisição enviada byte a byte", async () => {
      const conversation = await converse({ port, pieces: [...HEALTH_REQUEST.toString()], expectedResponses: 1 });

      expect(statusCodesOf(conversation)).toEqual(["200"]);
    });

    it("responde em ordem a várias requisições enviadas de uma vez (pipelining)", async () => {
      const notFoundRequest = rawRequest(["GET /nada HTTP/1.1", HOST]);
      const pipelined = HEALTH_REQUEST.toString() + notFoundRequest + HEALTH_REQUEST;

      const conversation = await converse({ port, pieces: [pipelined], expectedResponses: 3 });

      expect(statusCodesOf(conversation)).toEqual(["200", "404", "200"]);
    });

    it("completa a requisição cortada entre dois envios", async () => {
      const middle = HEALTH_REQUEST.length / 2;
      const firstPiece = HEALTH_REQUEST.toString() + HEALTH_REQUEST.subarray(0, middle).toString();
      const pieces = [firstPiece, HEALTH_REQUEST.subarray(middle).toString()];

      const conversation = await converse({ port, pieces, expectedResponses: 2 });

      expect(statusCodesOf(conversation)).toEqual(["200", "200"]);
    });
  });

  describe("com corpo chunked", () => {
    it("entrega à rota o corpo decodificado, mesmo com os chunks chegando em envios separados", async () => {
      const pieces = [CHUNKED_ECHO_HEAD, serializeChunk("fre"), serializeChunk("vo"), serializeChunkedBody([])];

      const conversation = await converse({ port, pieces, expectedResponses: 1 });

      expect(conversation.responses[0]?.endsWith(HEAD_TERMINATOR + "frevo")).toBe(true);
    });

    it("atende a requisição seguinte na mesma conexão depois de um corpo chunked", async () => {
      const pipelined = CHUNKED_ECHO_HEAD + serializeChunkedBody(["frevo"]) + HEALTH_REQUEST.toString();

      const conversation = await converse({ port, pieces: [pipelined], expectedResponses: 2 });

      expect(statusCodesOf(conversation)).toEqual(["200", "200"]);
    });
  });

  describe("com conexão persistente (keep-alive)", () => {
    it("mantém a conexão HTTP/1.1 aberta entre requisições enviadas em momentos diferentes", async () => {
      const pieces = [HEALTH_REQUEST.toString(), HEALTH_REQUEST.toString()];

      const conversation = await converse({ port, pieces, expectedResponses: 2 });

      expect(statusCodesOf(conversation)).toEqual(["200", "200"]);
      expect(connectionHeadersOf(conversation)).toEqual(["keep-alive", "keep-alive"]);
      expect(conversation.closedByServer).toBe(false);
    });

    it("fecha a conexão depois de responder a Connection: close e ignora o que vier depois", async () => {
      const closeRequest = rawRequest(["GET /health HTTP/1.1", HOST, "Connection: close"]);

      const conversation = await converse({ port, pieces: [closeRequest.toString() + HEALTH_REQUEST], expectedResponses: 2 });

      expect(statusCodesOf(conversation)).toEqual(["200"]);
      expect(connectionHeadersOf(conversation)).toEqual(["close"]);
      expect(conversation.closedByServer).toBe(true);
    });

    it("fecha a conexão depois de responder a HTTP/1.0 sem keep-alive", async () => {
      const legacyRequest = rawRequest(["GET /health HTTP/1.0"]);

      const conversation = await converse({ port, pieces: [legacyRequest.toString() + legacyRequest], expectedResponses: 2 });

      expect(connectionHeadersOf(conversation)).toEqual(["close"]);
      expect(conversation.closedByServer).toBe(true);
    });

    it("mantém a conexão HTTP/1.0 que pede keep-alive", async () => {
      const legacyKeepAlive = rawRequest(["GET /health HTTP/1.0", "Connection: keep-alive"]).toString();

      const conversation = await converse({ port, pieces: [legacyKeepAlive, legacyKeepAlive], expectedResponses: 2 });

      expect(connectionHeadersOf(conversation)).toEqual(["keep-alive", "keep-alive"]);
      expect(conversation.closedByServer).toBe(false);
    });
  });

  describe("com arquivos estáticos", () => {
    it("serve o arquivo da pasta public/ inteiro, com o Content-Type da extensão", async () => {
      const received = await receiveFrom(rawRequest(["GET /static/index.html HTTP/1.1", HOST, "Connection: close"]));

      expect(received).toContain("content-type: text/html; charset=utf-8" + CRLF);
      expect(received.endsWith(HEAD_TERMINATOR + (await readFile(PUBLIC_INDEX, "utf8")))).toBe(true);
    });

    it("responde a HEAD de um arquivo sem enviar o conteúdo", async () => {
      const received = await receiveFrom(rawRequest(["HEAD /static/style.css HTTP/1.1", HOST, "Connection: close"]));

      expect(received).toContain(`content-length: ${(await readFile(PUBLIC_STYLE)).length}` + CRLF);
      expect(received.endsWith(HEAD_TERMINATOR)).toBe(true);
    });

    it("serve vários arquivos em sequência na mesma conexão, como um navegador carregando uma página", async () => {
      const pipelined = ["/static/index.html", "/static/style.css", "/health"]
        .map((target) => rawRequest([`GET ${target} HTTP/1.1`, HOST]).toString())
        .join("");

      const conversation = await converse({ port, pieces: [pipelined], expectedResponses: 3 });

      expect(statusCodesOf(conversation)).toEqual(["200", "200", "200"]);
      expect(conversation.closedByServer).toBe(false);
    });

    it("não serve nada de fora da pasta public/", async () => {
      const response = await sendRaw(port, rawRequest(["GET /static/..%2F..%2Fpackage.json HTTP/1.1", HOST]));

      expect(response.startsWith("HTTP/1.1 404 Not Found" + CRLF)).toBe(true);
    });
  });

  describe("com HEAD", () => {
    it("responde só com a cabeça, informando o tamanho que o corpo teria", async () => {
      const received = await receiveFrom(rawRequest(["HEAD /health HTTP/1.1", HOST, "Connection: close"]));

      expect(received.startsWith("HTTP/1.1 200 OK" + CRLF)).toBe(true);
      expect(received).toContain("content-length: 3");
      expect(received.endsWith(HEAD_TERMINATOR)).toBe(true);
    });

    it("não deixa bytes que se misturem com a resposta seguinte na mesma conexão", async () => {
      const headRequest = rawRequest(["HEAD /health HTTP/1.1", HOST]);
      const closingGet = rawRequest(["GET /health HTTP/1.1", HOST, "Connection: close"]);

      const [headResponse = "", getResponse = ""] = splitResponses(await receiveFrom(Buffer.concat([headRequest, closingGet])));

      expect(headResponse.endsWith(HEAD_TERMINATOR)).toBe(true);
      expect(getResponse.endsWith(HEAD_TERMINATOR + "ok\n")).toBe(true);
    });
  });
});

function receiveFrom(raw: Buffer): Promise<string> {
  return receiveUntilClosed({ port, pieces: [raw.toString()] });
}

describe("trackOpenConnections", () => {
  it("conta as conexões enquanto estão abertas", async () => {
    const counted = createHttpServer(route);
    const openConnections = trackOpenConnections(counted);
    const countedPort = await listenOnFreePort(counted);

    const client = await connectTo(countedPort);
    await vi.waitFor(() => expect(openConnections()).toBe(1));
    client.destroy();
    await vi.waitFor(() => expect(openConnections()).toBe(0));
    await closeServer(counted);
  });
});

function connectTo(targetPort: number): Promise<net.Socket> {
  return new Promise((resolve, reject) => {
    const socket = net.connect(targetPort, LOCALHOST, () => resolve(socket));
    socket.on("error", reject);
  });
}

function connectionHeadersOf(conversation: Conversation): string[] {
  return conversation.responses.map((response) => CONNECTION_PATTERN.exec(response)?.[1] ?? "");
}
