import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";
import type { HttpResponse } from "../src/http/response.js";
import { STATUS_CODE } from "../src/http/status.js";
import { createApplicationRouter } from "../src/router.js";
import { buildRequest } from "./support/http-request.js";
import { TEST_LOCALE } from "./support/language.js";
import { expectStreamedBody } from "./support/response-body.js";

const route = createApplicationRouter(TEST_LOCALE);
const PUBLIC_INDEX = new URL("../public/index.html", import.meta.url);

describe("rotas da aplicação", () => {
  it("responde 200 com boas-vindas na raiz", async () => {
    expect(await routeTo("/")).toEqual({ status: STATUS_CODE.OK, body: "Olá, frevo\n" });
  });

  it("responde 200 com ok em /health", async () => {
    expect(await routeTo("/health")).toEqual({ status: STATUS_CODE.OK, body: "ok\n" });
  });

  describe("em /greet/:name", () => {
    it("cumprimenta pelo nome em português por padrão", async () => {
      expect((await routeTo("/greet/Jos%C3%A9")).body).toBe("Olá, José\n");
    });

    it.each([
      { language: "en", greeting: "Hello, Ana\n" },
      { language: "es", greeting: "Hola, Ana\n" },
      { language: "pt", greeting: "Olá, Ana\n" },
    ])("cumprimenta no idioma pedido em ?lang=$language", async ({ language, greeting }) => {
      expect((await routeTo(`/greet/Ana?lang=${language}`)).body).toBe(greeting);
    });

    it("usa o português quando o idioma pedido não é conhecido", async () => {
      expect((await routeTo("/greet/Ana?lang=xx")).body).toBe("Olá, Ana\n");
    });
  });

  describe("em /echo", () => {
    it("devolve os bytes recebidos sem alterá-los", async () => {
      const response = await route(buildRequest({ method: "POST", target: "/echo", body: "olá, eco" }));

      expect(Buffer.isBuffer(response.body)).toBe(true);
      expect(response.body.toString()).toBe("olá, eco");
    });

    it("repete o Content-Type que o cliente enviou", async () => {
      const request = buildRequest({ method: "POST", target: "/echo", headers: { "content-type": "application/json" } });

      expect((await route(request)).headers?.get("content-type")).toBe("application/json");
    });

    it("usa application/octet-stream quando o cliente não informa o tipo", async () => {
      const response = await route(buildRequest({ method: "POST", target: "/echo" }));

      expect(response.headers?.get("content-type")).toBe("application/octet-stream");
    });
  });

  describe("em /static/*", () => {
    it("serve os arquivos da pasta public/", async () => {
      const response = await routeTo("/static/index.html");

      expect(response.status).toBe(STATUS_CODE.OK);
      expect(expectStreamedBody(response.body).length).toBe((await readFile(PUBLIC_INDEX)).length);
    });

    it("informa o Content-Type pela extensão do arquivo", async () => {
      expect((await routeTo("/static/index.html")).headers?.get("content-type")).toBe("text/html; charset=utf-8");
    });

    it("não sai da pasta public/", async () => {
      expect((await routeTo("/static/../package.json")).status).toBe(STATUS_CODE.NOT_FOUND);
    });
  });

  it("responde 404 informando o alvo para rota desconhecida", async () => {
    const response = await routeTo("/nada");

    expect(response.status).toBe(STATUS_CODE.NOT_FOUND);
    expect(response.body).toContain("/nada");
  });

  it("diferencia rotas que só variam na barra final", async () => {
    expect((await routeTo("/health/")).status).toBe(STATUS_CODE.NOT_FOUND);
  });

  it.each([
    { scenario: "POST em rota só de leitura", method: "POST", target: "/", allow: "GET, HEAD" },
    { scenario: "GET em /echo, que só aceita POST", method: "GET", target: "/echo", allow: "POST" },
  ])("responde 405 para $scenario", async ({ method, target, allow }) => {
    const response = await route(buildRequest({ method, target }));

    expect(response.status).toBe(STATUS_CODE.METHOD_NOT_ALLOWED);
    expect(response.headers?.get("allow")).toBe(allow);
  });

  // RFC 9110 §9.3.2: a resposta a HEAD deve ser a mesma do GET; quem omite o corpo é a escrita da resposta.
  it("responde a HEAD exatamente como a GET", async () => {
    const headResponse = await route(buildRequest({ method: "HEAD", target: "/health" }));

    expect(headResponse).toEqual(await routeTo("/health"));
  });
});

async function routeTo(target: string): Promise<HttpResponse> {
  return route(buildRequest({ target }));
}
