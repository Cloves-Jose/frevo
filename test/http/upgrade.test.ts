import { describe, expect, it } from "vitest";
import { offersWebSocket, requestsWebSocket } from "../../src/http/upgrade.js";
import { buildRequest } from "../support/http-request.js";

const WEBSOCKET_HEADERS = { host: "localhost", connection: "Upgrade", upgrade: "websocket" };

describe("requestsWebSocket", () => {
  it("reconhece o pedido de WebSocket", () => {
    expect(requestsWebSocket(buildRequest({ headers: WEBSOCKET_HEADERS }))).toBe(true);
  });

  it("reconhece o Upgrade entre outras opções do Connection, em qualquer caixa", () => {
    const headers = { ...WEBSOCKET_HEADERS, connection: "keep-alive, UPGRADE", upgrade: "WebSocket" };

    expect(requestsWebSocket(buildRequest({ headers }))).toBe(true);
  });

  it("ignora o Upgrade que o Connection não marca como deste salto", () => {
    expect(requestsWebSocket(buildRequest({ headers: { ...WEBSOCKET_HEADERS, connection: "keep-alive" } }))).toBe(false);
  });

  it("ignora o pedido em HTTP/1.0, que não tem Upgrade", () => {
    expect(requestsWebSocket(buildRequest({ version: "HTTP/1.0", headers: WEBSOCKET_HEADERS }))).toBe(false);
  });

  it("ignora o pedido de troca para outro protocolo", () => {
    expect(requestsWebSocket(buildRequest({ headers: { ...WEBSOCKET_HEADERS, upgrade: "h2c" } }))).toBe(false);
  });
});

describe("offersWebSocket", () => {
  it("encontra o WebSocket numa lista de protocolos, com ou sem versão", () => {
    expect(offersWebSocket(new Map([["upgrade", "h2c, websocket/13"]]))).toBe(true);
  });

  it("encontra o WebSocket num Upgrade enviado em várias linhas", () => {
    expect(offersWebSocket(new Map([["upgrade", ["h2c", "websocket"]]]))).toBe(true);
  });

  it("não encontra nada sem Upgrade", () => {
    expect(offersWebSocket(new Map())).toBe(false);
  });

  it("não confunde um protocolo com nome parecido", () => {
    expect(offersWebSocket(new Map([["upgrade", "websocket2"]]))).toBe(false);
  });
});
