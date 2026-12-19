import { describe, expect, it } from "vitest";
import { buildForwardedRequest, type Hops } from "../../src/proxy/forwarded-request.js";
import { buildRequest } from "../support/http-request.js";

// 192.0.2.0/24 é reservado para documentação e testes (RFC 5737): nunca é o endereço de alguém de verdade.
const HOPS: Hops = { client: { remoteAddress: "192.0.2.10" }, backend: { host: "localhost", port: 3000 }, reusesConnections: true };

describe("buildForwardedRequest", () => {
  it("mantém método, alvo e corpo", () => {
    const request = buildRequest({ method: "POST", target: "/api/itens?pagina=2", body: "{}", headers: { host: "app.test" } });

    expect(buildForwardedRequest(request, HOPS)).toMatchObject({ method: "POST", target: "/api/itens?pagina=2", body: Buffer.from("{}") });
  });

  it("mantém o Host do cliente", () => {
    const request = buildRequest({ headers: { host: "localhost:8080" } });

    expect(buildForwardedRequest(request, HOPS).headers.get("host")).toBe("localhost:8080");
  });

  it("usa o endereço do backend como Host quando o cliente HTTP/1.0 não enviou um", () => {
    expect(buildForwardedRequest(buildRequest({ version: "HTTP/1.0" }), HOPS).headers.get("host")).toBe("localhost:3000");
  });

  it("deixa a conexão com o backend aberta depois da resposta, seja qual for o Connection do cliente", () => {
    const request = buildRequest({ headers: { host: "localhost", connection: "close" } });

    expect(buildForwardedRequest(request, HOPS).headers.has("connection")).toBe(false);
  });

  it("avisa o backend que a conexão não vai servir a outra requisição, sem o reaproveitamento", () => {
    const request = buildRequest({ headers: { host: "localhost", connection: "keep-alive" } });

    expect(buildForwardedRequest(request, { ...HOPS, reusesConnections: false }).headers.get("connection")).toBe("close");
  });

  it("refaz o pedido de WebSocket para a conexão com o backend", () => {
    const request = buildRequest({ headers: { host: "localhost", connection: "keep-alive, Upgrade", upgrade: "websocket" } });

    expect(Object.fromEntries(buildForwardedRequest(request, HOPS).headers)).toMatchObject({ connection: "upgrade", upgrade: "websocket" });
  });

  it("repassa os campos Sec-WebSocket-*, que são de ponta a ponta", () => {
    const headers = { host: "localhost", connection: "Upgrade", upgrade: "websocket", "sec-websocket-key": "dGhlIHNhbXBsZSBub25jZQ==", "sec-websocket-version": "13" };

    expect(Object.fromEntries(buildForwardedRequest(buildRequest({ headers }), HOPS).headers)).toMatchObject({
      "sec-websocket-key": "dGhlIHNhbXBsZSBub25jZQ==",
      "sec-websocket-version": "13",
    });
  });

  it("encaminha como requisição comum o pedido de troca para outro protocolo", () => {
    const request = buildRequest({ headers: { host: "localhost", connection: "Upgrade", upgrade: "h2c" } });
    const forwarded = buildForwardedRequest(request, HOPS);

    expect([forwarded.headers.has("connection"), forwarded.headers.has("upgrade")]).toEqual([false, false]);
  });

  it("não repassa os campos de salto nem o Expect", () => {
    const headers = { host: "localhost", connection: "x-salto", "x-salto": "1", "keep-alive": "timeout=5", expect: "100-continue", accept: "*/*" };

    expect([...buildForwardedRequest(buildRequest({ headers }), HOPS).headers.keys()].sort()).toEqual([
      "accept",
      "host",
      "x-forwarded-for",
      "x-forwarded-host",
      "x-forwarded-proto",
    ]);
  });

  it("conta ao backend quem é o cliente, por qual protocolo e por qual host ele chegou", () => {
    const forwarded = buildForwardedRequest(buildRequest({ headers: { host: "localhost:8080" } }), HOPS);

    expect(Object.fromEntries(forwarded.headers)).toMatchObject({
      "x-forwarded-for": "192.0.2.10",
      "x-forwarded-proto": "http",
      "x-forwarded-host": "localhost:8080",
    });
  });

  it("descarta o X-Forwarded-Host enviado pelo cliente quando não há Host para descrever", () => {
    const request = buildRequest({ version: "HTTP/1.0", headers: { "x-forwarded-host": "forjado.example" } });

    expect(buildForwardedRequest(request, HOPS).headers.has("x-forwarded-host")).toBe(false);
  });

  it("descarta o X-Forwarded-Prefix enviado pelo cliente, pois só o proxy sabe se removeu um prefixo", () => {
    const request = buildRequest({ headers: { host: "localhost", "x-forwarded-prefix": "/forjado" } });

    expect(buildForwardedRequest(request, HOPS).headers.has("x-forwarded-prefix")).toBe(false);
  });

  it("substitui o X-Forwarded-Proto enviado pelo cliente", () => {
    const request = buildRequest({ headers: { host: "localhost", "x-forwarded-proto": "https" } });

    expect(buildForwardedRequest(request, HOPS).headers.get("x-forwarded-proto")).toBe("http");
  });
});
