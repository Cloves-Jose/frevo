import type net from "node:net";
import { setImmediate as nextTurn } from "node:timers/promises";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { ConnectionInfo } from "../../src/http/handler.js";
import { discardResponse } from "../../src/http/response.js";
import { STATUS_CODE } from "../../src/http/status.js";
import { createProxyHandler } from "../../src/proxy/proxy-handler.js";
import { createHttpServer } from "../../src/server.js";
import {
  acceptWebSocketAndClose,
  acceptWebSocketAndEcho,
  replyWith,
  startFakeBackend,
  SWITCH_TO_WEBSOCKET,
  type BackendBehavior,
  type FakeBackend,
} from "../support/fake-backend.js";
import { expectHttpResponse, expectProtocolSwitch } from "../support/handler-response.js";
import { buildRequest, HOST, rawRequest } from "../support/http-request.js";
import { rawResponse } from "../support/http-response.js";
import { lendingOnce, settingsFor, settingsWith } from "../support/proxy-settings.js";
import { receiveUntilClosed, receiveUntilContains } from "../support/tcp-client.js";
import { closeServer, listenOnFreePort, silenceServerLogs } from "../support/tcp-server.js";

// O exemplo da RFC 6455 §1.3.
const WEBSOCKET_KEY = "dGhlIHNhbXBsZSBub25jZQ==";
const WEBSOCKET_REQUEST = buildRequest({
  target: "/chat",
  headers: { host: "localhost:8080", connection: "Upgrade", upgrade: "websocket", "sec-websocket-key": WEBSOCKET_KEY, "sec-websocket-version": "13" },
});
const RAW_WEBSOCKET_REQUEST = rawRequest([
  "GET /chat HTTP/1.1",
  HOST,
  "Connection: Upgrade",
  "Upgrade: websocket",
  `Sec-WebSocket-Key: ${WEBSOCKET_KEY}`,
  "Sec-WebSocket-Version: 13",
]).toString();
// 192.0.2.0/24 é reservado para documentação e testes (RFC 5737).
const BROWSER: ConnectionInfo = { remoteAddress: "192.0.2.10" };
const GREETING = "oi do backend";
const MESSAGE = "ping";
// Depois de o 101 passar pelo proxy e o túnel abrir.
const RESET_DELAY_MS = 20;
const REFUSAL = rawResponse(["HTTP/1.1 400 Bad Request", "Content-Length: 2"], "no");

let backend: FakeBackend | undefined;

beforeAll(() => {
  silenceServerLogs();
});

afterEach(async () => {
  await backend?.close();
  backend = undefined;
});

describe("createProxyHandler e o WebSocket", () => {
  it("pede ao backend a troca para WebSocket, com os campos Sec-WebSocket-* do cliente", async () => {
    backend = await startFakeBackend(acceptWebSocketAndEcho(GREETING));

    discardResponse(await createProxyHandler(settingsFor(backend.port))(WEBSOCKET_REQUEST, BROWSER));

    expect(Object.fromEntries(backend.received[0]?.headers ?? [])).toMatchObject({
      connection: "upgrade",
      upgrade: "websocket",
      "sec-websocket-key": WEBSOCKET_KEY,
    });
  });

  it("troca de protocolo com os campos do 101 do backend e o Proxy-Status dele", async () => {
    backend = await startFakeBackend(acceptWebSocketAndEcho(GREETING));

    const protocolSwitch = expectProtocolSwitch(await createProxyHandler(settingsFor(backend.port))(WEBSOCKET_REQUEST, BROWSER));
    protocolSwitch.discard?.();

    expect(protocolSwitch.headers?.get("sec-websocket-accept")).toEqual(["s3pPLMBiTxaQ9kYGzzhZRbK+xOo="]);
    expect(protocolSwitch.headers?.get("proxy-status")).toMatch(/received-status=101/);
  });

  it("repassa como resposta comum a recusa do backend", async () => {
    backend = await startFakeBackend(replyWith(REFUSAL));

    const response = expectHttpResponse(await createProxyHandler(settingsFor(backend.port))(WEBSOCKET_REQUEST, BROWSER));
    discardResponse(response);

    expect(response.status).toBe(STATUS_CODE.BAD_REQUEST);
  });

  it("encerra a conexão com o backend quando a troca é descartada", async () => {
    const backendClosed = Promise.withResolvers<void>();
    backend = await startFakeBackend(notifyingClose(acceptWebSocketAndEcho(GREETING), backendClosed.resolve));

    expectProtocolSwitch(await createProxyHandler(settingsFor(backend.port))(WEBSOCKET_REQUEST, BROWSER)).discard?.();

    await expect(backendClosed.promise).resolves.toBeUndefined();
  });

  it("só devolve o backend ao balanceador quando o túnel fecha", async () => {
    backend = await startFakeBackend(acceptWebSocketAndEcho(GREETING));
    const release = vi.fn();

    const protocolSwitch = expectProtocolSwitch(await createProxyHandler(settingsWith(lendingOnce(backend.port, release)))(WEBSOCKET_REQUEST, BROWSER));
    await nextTurn();
    expect(release).not.toHaveBeenCalled();

    protocolSwitch.discard?.();
    await vi.waitFor(() => expect(release).toHaveBeenCalledOnce());
  });
});

describe("frevo como proxy de WebSocket", () => {
  it("entrega ao cliente o 101 do backend e o que veio no mesmo pacote", async () => {
    backend = await startFakeBackend(acceptWebSocketAndEcho(GREETING));

    const received = await tunnelThrough(backend, (port) => receiveUntilContains({ port, pieces: [RAW_WEBSOCKET_REQUEST] }, GREETING));

    expect(received).toMatch(/^HTTP\/1\.1 101 Switching Protocols\r\n/);
  });

  it("leva ao backend os bytes do cliente e traz de volta os do backend", async () => {
    backend = await startFakeBackend(acceptWebSocketAndEcho(GREETING));

    const received = await tunnelThrough(backend, (port) => receiveUntilContains({ port, pieces: [RAW_WEBSOCKET_REQUEST, MESSAGE] }, MESSAGE));

    expect(received.endsWith(MESSAGE)).toBe(true);
  });

  it("leva ao backend os bytes que chegaram no mesmo pacote do pedido de troca", async () => {
    backend = await startFakeBackend(acceptWebSocketAndEcho(GREETING));
    const sameChunk = [RAW_WEBSOCKET_REQUEST + MESSAGE];

    const received = await tunnelThrough(backend, (port) => receiveUntilContains({ port, pieces: sameChunk }, MESSAGE));

    expect(received.endsWith(MESSAGE)).toBe(true);
  });

  it("fecha a conexão do cliente quando o backend fecha o túnel", async () => {
    backend = await startFakeBackend(acceptWebSocketAndClose("tchau"));

    const received = await tunnelThrough(backend, (port) => receiveUntilClosed({ port, pieces: [RAW_WEBSOCKET_REQUEST] }));

    expect(received.endsWith("tchau")).toBe(true);
  });

  it("fecha a conexão com o backend quando o cliente fecha o túnel", async () => {
    const backendClosed = Promise.withResolvers<void>();
    backend = await startFakeBackend(notifyingClose(acceptWebSocketAndEcho(GREETING), backendClosed.resolve));

    await tunnelThrough(backend, (port) => receiveUntilContains({ port, pieces: [RAW_WEBSOCKET_REQUEST] }, GREETING));

    await expect(backendClosed.promise).resolves.toBeUndefined();
  });

  it("derruba a conexão do cliente quando a do backend cai", async () => {
    backend = await startFakeBackend(acceptAndReset);

    const received = await tunnelThrough(backend, (port) => receiveUntilClosed({ port, pieces: [RAW_WEBSOCKET_REQUEST] }));

    expect(received).toMatch(/^HTTP\/1\.1 101 Switching Protocols\r\n/);
  });
});

function notifyingClose(behave: BackendBehavior, onClose: () => void): BackendBehavior {
  return (socket) => {
    socket.on("close", () => onClose());
    behave(socket);
  };
}

// O 101 sai inteiro antes do RST: a queda é do túnel, e não da troca com o backend.
function acceptAndReset(socket: net.Socket): void {
  socket.write(SWITCH_TO_WEBSOCKET, () => setTimeout(() => socket.resetAndDestroy(), RESET_DELAY_MS));
}

async function tunnelThrough<T>(target: FakeBackend, talk: (port: number) => Promise<T>): Promise<T> {
  const proxy = createHttpServer(createProxyHandler(settingsFor(target.port)));
  const port = await listenOnFreePort(proxy);
  try {
    return await talk(port);
  } finally {
    await closeServer(proxy);
  }
}
