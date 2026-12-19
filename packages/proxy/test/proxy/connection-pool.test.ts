import net from "node:net";
import { setTimeout as delay } from "node:timers/promises";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { RequestHandler } from "../../src/http/handler.js";
import { STATUS_CODE } from "../../src/http/status.js";
import { ConnectionPool, createConnectionPool, NO_REUSE } from "../../src/proxy/connection-pool.js";
import { BackendHealth } from "../../src/proxy/backend-health.js";
import { PersistentConnection } from "../../src/proxy/persistent-connection.js";
import { createProxyHandler, type ProxySettings } from "../../src/proxy/proxy-handler.js";
import { availableIn } from "../support/backend-pool.js";
import { refusedBecause } from "../support/backend-outage.js";
import { serializeChunkedBody } from "../support/chunked.js";
import { neverReply, replyWith, replyWithoutClosing, startFakeBackend, type BackendBehavior, type FakeBackend } from "../support/fake-backend.js";
import { expectHttpResponse } from "../support/handler-response.js";
import { buildRequest } from "../support/http-request.js";
import { rawResponse } from "../support/http-response.js";
import { settingsFor } from "../support/proxy-settings.js";
import { expectStreamedBody, readBodyStream } from "../support/response-body.js";
import { closeServer, listenOnFreePort, LOCALHOST } from "../support/tcp-server.js";

const CLIENT = { remoteAddress: LOCALHOST };
const OK = rawResponse(["HTTP/1.1 200 OK", "Content-Length: 2"], "ok");
const KEPT_OPEN = { status: 200, version: "HTTP/1.1", reason: "OK", headers: new Map<string, string>(), fields: [] };
// Bem maior que os buffers do stream e do kernel.
const HUGE_BYTES = 8 * 1024 * 1024;

let backend: FakeBackend | undefined;

afterEach(async () => {
  await backend?.close();
  backend = undefined;
});

describe("uma conexão com o backend que termina limpa", () => {
  it.each(["GET", "HEAD", "OPTIONS", "PUT", "DELETE"])("serve à próxima requisição: %s", async (method) => {
    const proxy = await proxyTo(replyWithoutClosing(method === "HEAD" ? rawResponse(["HTTP/1.1 200 OK", "Content-Length: 2"]) : OK));

    await proxy.ask(method);
    await proxy.ask(method);

    expect(proxy.backend.countConnections()).toBe(1);
  });

  it("serve à próxima depois de um corpo chunked", async () => {
    const proxy = await proxyTo(replyWithoutClosing(rawResponse(["HTTP/1.1 200 OK", "Transfer-Encoding: chunked"], serializeChunkedBody(["o", "k"]))));

    await proxy.ask("GET");
    await proxy.ask("GET");

    expect(proxy.backend.countConnections()).toBe(1);
  });

  it("serve à próxima mesmo depois de ser pausada por um cliente lento", async () => {
    const proxy = await proxyTo(replyWithoutClosing(rawResponse(["HTTP/1.1 200 OK", `Content-Length: ${HUGE_BYTES}`], "a".repeat(HUGE_BYTES))));

    expect((await proxy.ask("GET")).length).toBe(HUGE_BYTES);
    expect((await proxy.ask("GET")).length).toBe(HUGE_BYTES);

    expect(proxy.backend.countConnections()).toBe(1);
  });

  it("não é dividida entre requisições simultâneas", async () => {
    const proxy = await proxyTo((socket) => setTimeout(() => socket.write(OK), 20));

    await Promise.all([proxy.ask("GET"), proxy.ask("GET"), proxy.ask("GET")]);

    expect(proxy.backend.countConnections()).toBe(3);
  });

  it("não serve a um POST, que não pode ser repetido, mas a dele serve à próxima", async () => {
    const proxy = await proxyTo(replyWithoutClosing(OK));

    await proxy.ask("GET");
    await proxy.ask("POST");
    await proxy.ask("GET");

    expect(proxy.backend.countConnections()).toBe(2);
  });
});

describe("uma conexão com o backend que não pode ser reaproveitada", () => {
  it.each([
    { scenario: "o backend pede para fechar", response: rawResponse(["HTTP/1.1 200 OK", "Content-Length: 2", "Connection: close"], "ok") },
    { scenario: "o backend fala HTTP/1.0", response: rawResponse(["HTTP/1.0 200 OK", "Content-Length: 2"], "ok") },
    { scenario: "sobram bytes depois do corpo", response: Buffer.concat([OK, Buffer.from("sobra")]) },
    { scenario: "o prazo anunciado é curto demais", response: rawResponse(["HTTP/1.1 200 OK", "Content-Length: 2", "Keep-Alive: timeout=1"], "ok") },
  ])("é fechada quando $scenario", async ({ response }) => {
    const proxy = await proxyTo(replyWithoutClosing(response));

    await proxy.ask("GET");
    await proxy.ask("GET");

    expect(proxy.backend.countConnections()).toBe(2);
  });

  it("é fechada quando a resposta chega antes de a requisição sair inteira", async () => {
    const connections: net.Socket[] = [];
    const server = net.createServer((socket) => {
      connections.push(socket.pause().on("error", () => undefined));
      socket.write(OK);
    });
    const handle = createProxyHandler(settingsFor(await listenOnFreePort(server)));
    // Quanto cabe nos buffers do kernel varia com o sistema: a escrita da primeira requisição é que nunca termina.
    vi.spyOn(net.Socket.prototype, "write").mockImplementationOnce(() => false);

    await askThrough(handle, "PUT");
    await askThrough(handle, "GET");

    expect(connections).toHaveLength(2);
    connections.forEach((socket) => socket.destroy());
    await closeServer(server);
  });

  it("é fechada quando o corpo é abandonado no meio", async () => {
    const proxy = await proxyTo(replyWithoutClosing(rawResponse(["HTTP/1.1 200 OK", "Content-Length: 10"], "meta")));
    const response = expectHttpResponse(await proxy.handle(requestWith("GET"), CLIENT));

    expectStreamedBody(response.body).discard?.();
    await proxy.statusOf("GET");

    expect(proxy.backend.countConnections()).toBe(2);
  });
});

describe("sem o reaproveitamento", () => {
  it("cada requisição abre a sua conexão, mesmo que o backend mantenha a anterior aberta", async () => {
    const proxy = await proxyTo(replyWithoutClosing(OK));
    const handle = withoutReuse(proxy);

    await askThrough(handle, "GET");
    await askThrough(handle, "GET");

    expect(proxy.backend.countConnections()).toBe(2);
  });

  it("o backend é avisado de que a conexão não vai servir a outra requisição", async () => {
    const proxy = await proxyTo(replyWithoutClosing(OK));

    await askThrough(withoutReuse(proxy), "GET");

    expect(proxy.backend.received[0]?.headers.get("connection")).toBe("close");
  });
});

describe("uma conexão parada que o backend fechou", () => {
  it.each(["GET", "PUT"])("não aparece para o cliente: a requisição vai por uma nova (%s)", async (method) => {
    const proxy = await proxyTo(answerOncePerConnection());

    await proxy.ask(method);

    expect(await proxy.ask(method)).toBe("ok");
    expect(proxy.backend.received).toHaveLength(3);
  });

  it("não tira o backend do rodízio", async () => {
    const proxy = await proxyTo(answerOncePerConnection());

    await proxy.ask("GET");
    await proxy.ask("GET");

    expect(availableIn(proxy.settings.health)).toHaveLength(1);
  });

  it("só é trocada uma vez: se a nova também cair, a resposta é 502", async () => {
    const proxy = await proxyTo(inOrder([replyWithoutClosing(OK), hangUp, hangUp]));

    await proxy.ask("GET");

    expect(await proxy.statusOf("GET")).toBe(STATUS_CODE.BAD_GATEWAY);
    expect(proxy.backend.received).toHaveLength(3);
  });

  it("não vale para um timeout: o backend pode estar processando a requisição", async () => {
    const proxy = await proxyTo(inOrder([replyWithoutClosing(OK), neverReply]));

    await proxy.ask("GET");

    expect(await proxy.statusOf("GET")).toBe(STATUS_CODE.GATEWAY_TIMEOUT);
    expect(proxy.backend.received).toHaveLength(2);
  });

  it("não vale para uma resposta que começou", async () => {
    const proxy = await proxyTo(inOrder([replyWithoutClosing(OK), replyWith(Buffer.from("HTTP/1.1 200"))]));

    await proxy.ask("GET");

    expect(await proxy.statusOf("GET")).toBe(STATUS_CODE.BAD_GATEWAY);
    expect(proxy.backend.received).toHaveLength(2);
  });
});

describe("ConnectionPool", () => {
  it("fecha uma conexão parada depois do prazo", async () => {
    const pool = new ConnectionPool({ maxIdlePerBackend: 1, idleMs: 30 });
    const connection = await openConnection();

    pool.keepAfter(KEPT_OPEN, connection);

    await vi.waitFor(() => expect(connection.socket.destroyed).toBe(true));
    expect(pool.take(connection.backend)).toBeUndefined();
  });

  it("não aplica o prazo da conexão parada à que já foi entregue", async () => {
    const pool = new ConnectionPool({ maxIdlePerBackend: 1, idleMs: 30 });
    const connection = await openConnection();

    pool.keepAfter(KEPT_OPEN, connection);
    pool.take(connection.backend)?.neverExpire();
    await delay(80);

    expect(connection.socket.destroyed).toBe(false);
    connection.close();
  });

  it("entrega primeiro a usada por último", async () => {
    const pool = new ConnectionPool();
    const [older, newer] = [await openConnection(), await openConnection()];

    pool.keepAfter(KEPT_OPEN, older);
    pool.keepAfter(KEPT_OPEN, newer);

    expect(pool.take(older.backend)).toBe(newer);
    [older, newer].forEach((connection) => connection.close());
  });

  it("não entrega a mesma duas vezes", async () => {
    const pool = new ConnectionPool();
    const connection = await openConnection();

    pool.keepAfter(KEPT_OPEN, connection);
    pool.take(connection.backend);

    expect(pool.take(connection.backend)).toBeUndefined();
    connection.close();
  });

  it("volta a ler a que um cliente lento deixou pausada, para perceber quando o backend a fecha", async () => {
    const connection = await openConnection();
    connection.socket.pause();

    new ConnectionPool().keepAfter(KEPT_OPEN, connection);

    expect(connection.socket.isPaused()).toBe(false);
    connection.close();
  });

  it("fecha a que passa do máximo de paradas", async () => {
    const pool = new ConnectionPool({ maxIdlePerBackend: 1, idleMs: 1_000 });
    const [first, second] = [await openConnection(), await openConnection()];

    pool.keepAfter(KEPT_OPEN, first);
    pool.keepAfter(KEPT_OPEN, second);

    expect([first.socket.destroyed, second.socket.destroyed]).toEqual([false, true]);
    first.close();
  });

  it("esquece a parada que recebe bytes que ninguém pediu", async () => {
    backend = await startFakeBackend(neverReply);
    const pool = new ConnectionPool();
    const connection = await openConnection();

    pool.keepAfter(KEPT_OPEN, connection);
    connection.socket.emit("data", Buffer.from("HTTP/1.1 408 Request Timeout\r\n\r\n"));

    expect(pool.take(connection.backend)).toBeUndefined();
  });

  it("fecha as paradas de um backend que caiu, e só as dele", async () => {
    const [connection, other] = [await openConnection(), await openConnection({ host: "localhost" })];
    const health = new BackendHealth([connection.backend, other.backend]);
    const pool = createConnectionPool(health);

    pool.keepAfter(KEPT_OPEN, connection);
    pool.keepAfter(KEPT_OPEN, other);
    health.markDown(connection.backend, refusedBecause("caiu"));

    expect([connection.socket.destroyed, other.socket.destroyed]).toEqual([true, false]);
    other.close();
  });
});

interface ProxyUnderTest {
  backend: FakeBackend;
  settings: ProxySettings;
  handle: RequestHandler;
  ask: (method: string) => Promise<string>;
  statusOf: (method: string) => Promise<number>;
}

async function proxyTo(behave: BackendBehavior): Promise<ProxyUnderTest> {
  backend = await startFakeBackend(behave);
  const settings = settingsFor(backend.port);
  const handle = createProxyHandler(settings);
  const statusOf = async (method: string): Promise<number> => expectHttpResponse(await handle(requestWith(method), CLIENT)).status;
  return { backend, settings, handle, ask: (method) => askThrough(handle, method), statusOf };
}

function withoutReuse({ settings }: ProxyUnderTest): RequestHandler {
  return createProxyHandler({ ...settings, connections: createConnectionPool(settings.health, NO_REUSE) });
}

async function askThrough(handle: RequestHandler, method: string): Promise<string> {
  const { body: streamed } = expectHttpResponse(await handle(requestWith(method), CLIENT));
  return (await readBodyStream(streamed)).toString();
}

function requestWith(method: string): ReturnType<typeof buildRequest> {
  return buildRequest({ method, headers: { host: "localhost" } });
}

const hangUp: BackendBehavior = (socket) => socket.destroy();

// Um comportamento para cada requisição, na ordem em que chegam.
function inOrder(behaviors: BackendBehavior[]): BackendBehavior {
  const remaining = behaviors.values();
  return (socket) => remaining.next().value?.(socket);
}

// Responde à primeira requisição de cada conexão e derruba a conexão na segunda, como quem já a estava fechando.
function answerOncePerConnection(): BackendBehavior {
  const answered = new WeakSet<net.Socket>();
  return (socket) => {
    if (answered.has(socket)) {
      return hangUp(socket);
    }
    answered.add(socket);
    socket.write(OK);
  };
}

async function openConnection({ host }: { host: string } = { host: LOCALHOST }): Promise<PersistentConnection> {
  backend ??= await startFakeBackend(neverReply);
  const connection = new PersistentConnection({ host, port: backend.port });
  await vi.waitFor(() => expect(connection.isOpen).toBe(true));
  return connection;
}
