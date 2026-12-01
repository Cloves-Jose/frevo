import { describe, expect, it } from "vitest";
import type { HttpRequest } from "../src/http/request.js";
import { STATUS_CODE } from "../src/http/status.js";
import { route } from "../src/router.js";

describe("route", () => {
  it("responde 200 com boas-vindas na raiz", () => {
    expect(route(requestFor("/"))).toEqual({ status: STATUS_CODE.OK, body: "Olá, frevo\n" });
  });

  it("responde 200 com ok em /health", () => {
    expect(route(requestFor("/health"))).toEqual({ status: STATUS_CODE.OK, body: "ok\n" });
  });

  it("responde 404 informando o alvo para rota desconhecida", () => {
    const response = route(requestFor("/nada"));

    expect(response.status).toBe(STATUS_CODE.NOT_FOUND);
    expect(response.body).toContain("/nada");
  });

  it("diferencia rotas que só variam na barra final", () => {
    expect(route(requestFor("/health/")).status).toBe(STATUS_CODE.NOT_FOUND);
  });

  // RFC 9110 §9.3.2: a resposta a HEAD deve ser a mesma do GET; quem omite o corpo é a serialização.
  it("responde a HEAD exatamente como a GET", () => {
    expect(route(requestFor("/health", "HEAD"))).toEqual(route(requestFor("/health", "GET")));
  });
});

function requestFor(target: string, method = "GET"): HttpRequest {
  return {
    method,
    target,
    version: "HTTP/1.1",
    headers: new Map(),
    body: Buffer.alloc(0),
  };
}
