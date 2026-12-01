import { describe, expect, it } from "vitest";
import { CRLF } from "../src/http/constants.js";
import type { HttpRequest } from "../src/http/request.js";
import { route } from "../src/router.js";

describe("route", () => {
  it("responde 200 com boas-vindas na raiz", () => {
    const response = route(requestFor("/"));

    expect(statusLineOf(response)).toBe("HTTP/1.1 200 OK");
    expect(response.endsWith("Olá, frevo\n")).toBe(true);
  });

  it("responde 200 com ok em /health", () => {
    const response = route(requestFor("/health"));

    expect(statusLineOf(response)).toBe("HTTP/1.1 200 OK");
    expect(response.endsWith("ok\n")).toBe(true);
  });

  it("responde 404 informando o alvo para rota desconhecida", () => {
    const response = route(requestFor("/nada"));

    expect(statusLineOf(response)).toBe("HTTP/1.1 404 Not Found");
    expect(response).toContain("/nada");
  });

  it("diferencia rotas que só variam na barra final", () => {
    const response = route(requestFor("/health/"));

    expect(statusLineOf(response)).toBe("HTTP/1.1 404 Not Found");
  });
});

function requestFor(target: string): HttpRequest {
  return {
    method: "GET",
    target,
    version: "HTTP/1.1",
    headers: new Map(),
    body: Buffer.alloc(0),
  };
}

function statusLineOf(response: string): string {
  return response.split(CRLF)[0] ?? "";
}
