import { describe, expect, it } from "vitest";
import type { HttpResponse } from "../../src/http/response.js";
import { createRouter, type RouteParams } from "../../src/http/routing.js";
import { STATUS_CODE } from "../../src/http/status.js";
import { buildRequest } from "../support/http-request.js";

// Cada handler devolve o próprio nome e os parâmetros recebidos, para o teste saber qual rota atendeu.
const route = createRouter([
  { method: "GET", path: "/", handle: () => answeredBy("raiz") },
  { method: "GET", path: "/users/me", handle: () => answeredBy("eu") },
  { method: "GET", path: "/users/:id", handle: (_request, params) => answeredBy("usuário", params) },
  { method: "POST", path: "/users", handle: () => answeredBy("criar usuário") },
  { method: "GET", path: "/users/:userId/posts/:postId", handle: (_request, params) => answeredBy("post", params) },
  { method: "POST", path: "/upload", handle: () => answeredBy("upload") },
]);

describe("createRouter", () => {
  describe("ao casar caminhos", () => {
    it("atende a raiz", () => {
      expect(route(buildRequest({ target: "/" })).body).toBe("raiz");
    });

    it("entrega o parâmetro de um segmento variável", () => {
      expect(route(buildRequest({ target: "/users/42" })).body).toBe("usuário id=42");
    });

    it("entrega vários parâmetros pelo nome", () => {
      expect(route(buildRequest({ target: "/users/7/posts/99" })).body).toBe("post userId=7 postId=99");
    });

    it("entrega o parâmetro já decodificado", () => {
      expect(route(buildRequest({ target: "/users/Jos%C3%A9" })).body).toBe("usuário id=José");
    });

    it("ignora a query na hora de casar o caminho", () => {
      expect(route(buildRequest({ target: "/users/42?full=true" })).body).toBe("usuário id=42");
    });

    it("prefere a rota declarada primeiro quando duas casam com o mesmo caminho", () => {
      expect(route(buildRequest({ target: "/users/me" })).body).toBe("eu");
    });
  });

  describe("quando nenhuma rota casa com o caminho", () => {
    it.each([
      { scenario: "caminho desconhecido", target: "/nada" },
      { scenario: "parâmetro vazio", target: "/users/" },
      { scenario: "segmentos a mais", target: "/users/42/extra" },
      { scenario: "barra final", target: "/upload/" },
    ])("responde 404 para $scenario", ({ target }) => {
      const response = route(buildRequest({ target }));

      expect(response.status).toBe(STATUS_CODE.NOT_FOUND);
      expect(response.body).toContain(target);
    });
  });

  describe("quando o caminho existe, mas não com esse método", () => {
    it("responde 405 com os métodos aceitos no Allow", () => {
      const response = route(buildRequest({ method: "GET", target: "/upload" }));

      expect(response.status).toBe(STATUS_CODE.METHOD_NOT_ALLOWED);
      expect(response.headers?.get("allow")).toBe("POST");
    });

    it("inclui HEAD no Allow de uma rota GET", () => {
      const response = route(buildRequest({ method: "POST", target: "/users/42" }));

      expect(response.headers?.get("allow")).toBe("GET, HEAD");
    });

    it("junta no Allow, sem repetir, os métodos de todas as rotas que casam com o caminho", () => {
      const response = route(buildRequest({ method: "POST", target: "/users/me" }));

      expect(response.headers?.get("allow")).toBe("GET, HEAD");
    });

    it("responde 405 a HEAD numa rota que só aceita POST", () => {
      expect(route(buildRequest({ method: "HEAD", target: "/upload" })).status).toBe(STATUS_CODE.METHOD_NOT_ALLOWED);
    });
  });

  it("atende HEAD com a rota GET do mesmo caminho", () => {
    expect(route(buildRequest({ method: "HEAD", target: "/users/42" })).body).toBe("usuário id=42");
  });
});

function answeredBy(name: string, params: RouteParams = new Map()): HttpResponse {
  const formattedParams = [...params].map(([key, value]) => ` ${key}=${value}`).join("");
  return { status: STATUS_CODE.OK, body: name + formattedParams };
}
