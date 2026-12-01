import { describe, expect, it } from "vitest";
import { STATUS_CODE } from "../src/http/status.js";
import { route } from "../src/router.js";
import { buildRequest } from "./support/http-request.js";

describe("rotas da aplicação", () => {
  it("responde 200 com boas-vindas na raiz", () => {
    expect(route(buildRequest({ target: "/" }))).toEqual({ status: STATUS_CODE.OK, body: "Olá, frevo\n" });
  });

  it("responde 200 com ok em /health", () => {
    expect(route(buildRequest({ target: "/health" }))).toEqual({ status: STATUS_CODE.OK, body: "ok\n" });
  });

  describe("em /greet/:name", () => {
    it("cumprimenta pelo nome em português por padrão", () => {
      expect(route(buildRequest({ target: "/greet/Jos%C3%A9" })).body).toBe("Olá, José\n");
    });

    it.each([
      { language: "en", greeting: "Hello, Ana\n" },
      { language: "es", greeting: "Hola, Ana\n" },
      { language: "pt", greeting: "Olá, Ana\n" },
    ])("cumprimenta no idioma pedido em ?lang=$language", ({ language, greeting }) => {
      expect(route(buildRequest({ target: `/greet/Ana?lang=${language}` })).body).toBe(greeting);
    });

    it("usa o português quando o idioma pedido não é conhecido", () => {
      expect(route(buildRequest({ target: "/greet/Ana?lang=xx" })).body).toBe("Olá, Ana\n");
    });
  });

  it("devolve em /echo o corpo recebido", () => {
    const response = route(buildRequest({ method: "POST", target: "/echo", body: "olá, eco" }));

    expect(response).toEqual({ status: STATUS_CODE.OK, body: "olá, eco" });
  });

  it("responde 404 informando o alvo para rota desconhecida", () => {
    const response = route(buildRequest({ target: "/nada" }));

    expect(response.status).toBe(STATUS_CODE.NOT_FOUND);
    expect(response.body).toContain("/nada");
  });

  it("diferencia rotas que só variam na barra final", () => {
    expect(route(buildRequest({ target: "/health/" })).status).toBe(STATUS_CODE.NOT_FOUND);
  });

  it.each([
    { scenario: "POST em rota só de leitura", method: "POST", target: "/", allow: "GET, HEAD" },
    { scenario: "GET em /echo, que só aceita POST", method: "GET", target: "/echo", allow: "POST" },
  ])("responde 405 para $scenario", ({ method, target, allow }) => {
    const response = route(buildRequest({ method, target }));

    expect(response.status).toBe(STATUS_CODE.METHOD_NOT_ALLOWED);
    expect(response.headers?.get("allow")).toBe(allow);
  });

  // RFC 9110 §9.3.2: a resposta a HEAD deve ser a mesma do GET; quem omite o corpo é a serialização.
  it("responde a HEAD exatamente como a GET", () => {
    const headResponse = route(buildRequest({ method: "HEAD", target: "/health" }));

    expect(headResponse).toEqual(route(buildRequest({ method: "GET", target: "/health" })));
  });
});
