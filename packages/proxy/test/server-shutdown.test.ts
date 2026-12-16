import net from "node:net";
import { PassThrough } from "node:stream";
import { setTimeout as delay } from "node:timers/promises";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { RequestHandler } from "../src/http/handler.js";
import type { HttpResponse } from "../src/http/response.js";
import { createProxyHandler } from "../src/proxy/proxy-handler.js";
import { createHttpServer, type HttpServer } from "../src/server.js";
import { acceptWebSocketAndEcho, startFakeBackend } from "./support/fake-backend.js";
import { HOST, rawRequest } from "./support/http-request.js";
import { bodyOf, splitResponses } from "./support/http-response.js";
import { LogBook } from "./support/log-book.js";
import { settingsFor } from "./support/proxy-settings.js";
import { listenOnFreePort, LOCALHOST } from "./support/tcp-server.js";

// Folgado: só um encerramento que trava chega até ele.
const LONG_DEADLINE_MS = 3_000;
const SHORT_DEADLINE_MS = 50;
const GET = rawRequest(["GET / HTTP/1.1", HOST]).toString();

// Um cliente que guarda o que recebeu e avisa quando a conexão fecha.
class Client {
  received = "";
  readonly closed: Promise<void>;

  constructor(readonly socket: net.Socket) {
    socket.on("data", (chunk: Buffer) => (this.received += chunk.toString()));
    socket.on("error", () => undefined);
    this.closed = new Promise((resolve) => socket.once("close", () => resolve()));
  }

  async waitFor(text: string): Promise<void> {
    await vi.waitFor(() => expect(this.received).toContain(text));
  }
}

const handle = vi.fn<RequestHandler>();
let server: HttpServer;
let port: number;

beforeEach(async () => {
  await listen(handle);
});

afterEach(async () => {
  handle.mockReset();
  await server.shutDown(0);
});

async function listen(handler: RequestHandler): Promise<void> {
  server = createHttpServer(handler, { logger: new LogBook() });
  port = await listenOnFreePort(server);
}

async function connect(): Promise<Client> {
  const accepted = new Promise((resolve) => server.once("connection", resolve));
  const client = new Client(net.connect(port, LOCALHOST));
  await accepted;
  return client;
}

// Um handler que só responde quando o teste manda.
function holdResponse(): (response: HttpResponse) => void {
  const { promise, resolve } = Promise.withResolvers<HttpResponse>();
  handle.mockReturnValueOnce(promise);
  return resolve;
}

async function sendAndWaitForHandler(client: Client, raw = GET): Promise<void> {
  client.socket.write(raw);
  await vi.waitFor(() => expect(handle).toHaveBeenCalled());
}

const ok = (body: string): HttpResponse => ({ status: 200, body });

describe("HttpServer.shutDown", () => {
  it("termina a resposta em andamento, avisa que vai fechar e não corta ninguém", async () => {
    const respond = holdResponse();
    const client = await connect();
    await sendAndWaitForHandler(client);

    const shutdown = server.shutDown(LONG_DEADLINE_MS);
    respond(ok("inteira"));

    expect(await shutdown).toBe(0);
    await client.closed;
    expect(bodyOf(client.received)).toBe("inteira");
    expect(client.received).toContain("connection: close");
  });

  it("fecha logo a conexão parada entre duas requisições", async () => {
    handle.mockResolvedValue(ok("primeira"));
    const client = await connect();
    client.socket.write(GET);
    await client.waitFor("primeira");

    expect(await server.shutDown(LONG_DEADLINE_MS)).toBe(0);
  });

  it("recusa conexões novas enquanto termina as antigas", async () => {
    const respond = holdResponse();
    await sendAndWaitForHandler(await connect());
    const shutdown = server.shutDown(LONG_DEADLINE_MS);

    const refused = await new Promise((resolve) => net.connect(port, LOCALHOST).once("error", (error: NodeJS.ErrnoException) => resolve(error.code)));
    respond(ok(""));
    await shutdown;

    expect(refused).toBe("ECONNREFUSED");
  });

  it("espera o resto da requisição que estava chegando, e a atende", async () => {
    handle.mockResolvedValue(ok("atendida"));
    const client = await connect();
    client.socket.write(GET.slice(0, 10));
    await delay(SHORT_DEADLINE_MS);

    const shutdown = server.shutDown(LONG_DEADLINE_MS);
    client.socket.write(GET.slice(10));

    expect(await shutdown).toBe(0);
    await client.closed;
    expect(bodyOf(client.received)).toBe("atendida");
  });

  it("não atende a requisição que estava na fila da mesma conexão", async () => {
    const respond = holdResponse();
    const client = await connect();
    await sendAndWaitForHandler(client, GET + GET);

    const shutdown = server.shutDown(LONG_DEADLINE_MS);
    respond(ok("primeira"));
    await shutdown;
    await client.closed;

    expect(splitResponses(client.received)).toHaveLength(1);
    expect(handle).toHaveBeenCalledOnce();
  });

  it("fecha depois da resposta cujo corpo já estava saindo, sem atender a próxima da fila", async () => {
    const stream = new PassThrough();
    handle.mockResolvedValue({ status: 200, body: { open: () => stream } });
    const client = await connect();
    client.socket.write(GET + GET);
    stream.write("começo");
    await client.waitFor("começo");

    const shutdown = server.shutDown(LONG_DEADLINE_MS);
    stream.end("fim");

    expect(await shutdown).toBe(0);
    await client.waitFor("fim");
    expect(handle).toHaveBeenCalledOnce();
  });

  it("no fim do prazo, corta a resposta que não terminou, e conta quantas cortou", async () => {
    holdResponse();
    const client = await connect();
    await sendAndWaitForHandler(client);

    expect(await server.shutDown(SHORT_DEADLINE_MS)).toBe(1);
    await client.closed;
    expect(client.received).toBe("");
  });

  it("termina mesmo se nunca chegou a ouvir numa porta", async () => {
    expect(await createHttpServer(handle).shutDown(LONG_DEADLINE_MS)).toBe(0);
  });

  it("deixa um WebSocket conversar até o prazo, e só então o corta", async () => {
    const backend = await startFakeBackend(acceptWebSocketAndEcho("oi"));
    await server.shutDown(0);
    await listen(createProxyHandler(settingsFor(backend.port)));
    const client = await connect();
    client.socket.write(rawRequest(["GET /chat HTTP/1.1", HOST, "Connection: Upgrade", "Upgrade: websocket"]));
    await client.waitFor("oi");

    const shutdown = server.shutDown(SHORT_DEADLINE_MS * 4);
    client.socket.write("ainda aqui");
    await client.waitFor("ainda aqui");

    expect(await shutdown).toBe(1);
    await backend.close();
  });
});
