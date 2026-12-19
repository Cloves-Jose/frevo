import { setTimeout as delay } from "node:timers/promises";
import { describe, expect, it } from "vitest";
import type { HttpResponse } from "../../src/http/response.js";
import { createRouter, type RouteParams } from "../../src/http/routing.js";
import { STATUS_CODE } from "../../src/http/status.js";
import { buildRequest } from "../support/http-request.js";
import { TEST_LOCALE } from "../support/language.js";

const ASYNC_HANDLER_DELAY_MS = 5;

// Cada handler devolve o próprio nome e os parâmetros recebidos, para o teste saber qual rota atendeu.
const route = createRouter([
  { method: "GET", path: "/", handle: () => answeredBy("raiz") },
  { method: "GET", path: "/users/me", handle: () => answeredBy("eu") },
  { method: "GET", path: "/users/:id", handle: (_request, params) => answeredBy("usuário", params) },
  { method: "POST", path: "/users", handle: () => answeredBy("criar usuário") },
  { method: "GET", path: "/users/:userId/posts/:postId", handle: (_request, params) => answeredBy("post", params) },
  { method: "POST", path: "/upload", handle: () => answeredBy("upload") },
  { method: "GET", path: "/files/*", handle: (request) => answeredBy(`arquivos ${request.pathSegments.join("|")}`) },
  { method: "GET", path: "/slow", handle: answerLater },
], TEST_LOCALE);

describe("createRouter", () => {
  describe("ao casar caminhos", () => {
    it("atende a raiz", async () => {
      expect(await bodyFor("/")).toBe("raiz");
    });

    it("entrega o parâmetro de um segmento variável", async () => {
      expect(await bodyFor("/users/42")).toBe("usuário id=42");
    });

    it("entrega vários parâmetros pelo nome", async () => {
      expect(await bodyFor("/users/7/posts/99")).toBe("post userId=7 postId=99");
    });

    it("entrega o parâmetro já decodificado", async () => {
      expect(await bodyFor("/users/Jos%C3%A9")).toBe("usuário id=José");
    });

    it("ignora a query na hora de casar o caminho", async () => {
      expect(await bodyFor("/users/42?full=true")).toBe("usuário id=42");
    });

    it("prefere a rota declarada primeiro quando duas casam com o mesmo caminho", async () => {
      expect(await bodyFor("/users/me")).toBe("eu");
    });

    it("espera o handler assíncrono", async () => {
      expect(await bodyFor("/slow")).toBe("demorou");
    });
  });

  describe("com curinga no fim do padrão", () => {
    it.each([
      { scenario: "um segmento", target: "/files/a.css", segments: "files|a.css" },
      { scenario: "vários segmentos", target: "/files/css/site/a.css", segments: "files|css|site|a.css" },
      { scenario: "segmento vazio, que fica para o handler decidir", target: "/files/", segments: "files|" },
    ])("casa com $scenario restante", async ({ target, segments }) => {
      expect(await bodyFor(target)).toBe(`arquivos ${segments}`);
    });

    it("não casa sem nenhum segmento no lugar do curinga", async () => {
      expect((await route(buildRequest({ target: "/files" }))).status).toBe(STATUS_CODE.NOT_FOUND);
    });
  });

  describe("quando nenhuma rota casa com o caminho", () => {
    it.each([
      { scenario: "caminho desconhecido", target: "/nada" },
      { scenario: "parâmetro vazio", target: "/users/" },
      { scenario: "segmentos a mais", target: "/users/42/extra" },
      { scenario: "barra final", target: "/upload/" },
    ])("responde 404 para $scenario", async ({ target }) => {
      const response = await route(buildRequest({ target }));

      expect(response.status).toBe(STATUS_CODE.NOT_FOUND);
      expect(response.body).toContain(target);
    });

    it("responde 400 para uma codificação percentual que não dá para ler", async () => {
      const response = await route(buildRequest({ target: "/users/%zz" }));

      expect(response.status).toBe(STATUS_CODE.BAD_REQUEST);
      expect(response.body).toContain("/users/%zz");
    });

    it("cita o caminho com os acentos legíveis", async () => {
      const targetAsRead = Buffer.from("/ação").toString("latin1");

      expect((await route(buildRequest({ target: targetAsRead }))).body).toContain("/ação");
    });
  });

  describe("quando o caminho existe, mas não com esse método", () => {
    it("responde 405 com os métodos aceitos no Allow", async () => {
      const response = await route(buildRequest({ method: "GET", target: "/upload" }));

      expect(response.status).toBe(STATUS_CODE.METHOD_NOT_ALLOWED);
      expect(response.headers?.get("allow")).toBe("POST");
    });

    it("inclui HEAD no Allow de uma rota GET", async () => {
      const response = await route(buildRequest({ method: "POST", target: "/users/42" }));

      expect(response.headers?.get("allow")).toBe("GET, HEAD");
    });

    it("junta no Allow, sem repetir, os métodos de todas as rotas que casam com o caminho", async () => {
      const response = await route(buildRequest({ method: "POST", target: "/users/me" }));

      expect(response.headers?.get("allow")).toBe("GET, HEAD");
    });

    it("responde 405 a HEAD numa rota que só aceita POST", async () => {
      const response = await route(buildRequest({ method: "HEAD", target: "/upload" }));

      expect(response.status).toBe(STATUS_CODE.METHOD_NOT_ALLOWED);
    });
  });

  it("atende HEAD com a rota GET do mesmo caminho", async () => {
    expect(await bodyFor("/users/42", "HEAD")).toBe("usuário id=42");
  });
});

async function bodyFor(target: string, method = "GET"): Promise<HttpResponse["body"]> {
  return (await route(buildRequest({ method, target }))).body;
}

function answeredBy(name: string, params: RouteParams = new Map()): HttpResponse {
  const formattedParams = [...params].map(([key, value]) => ` ${key}=${value}`).join("");
  return { status: STATUS_CODE.OK, body: name + formattedParams };
}

async function answerLater(): Promise<HttpResponse> {
  await delay(ASYNC_HANDLER_DELAY_MS);
  return answeredBy("demorou");
}
