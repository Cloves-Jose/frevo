import { EXCHANGE_KIND, RESPONSE_ORIGIN, type ExchangeEvent, type HeaderList } from "@frevo/events";
import { describe, expect, it } from "vitest";

import { CORS_PROBLEM, corsBlockOf } from "../../../../src/entities/traffic";
import { buildExchange } from "../../../support/traffic-snapshot";

const PAGE = "http://localhost:5173";
const FROM_PAGE: HeaderList = [["host", "localhost:8080"], ["origin", PAGE]];
const ALLOW_PAGE: HeaderList = [["access-control-allow-origin", PAGE]];

function exchangeWith(requestHeaders: HeaderList, responseHeaders: HeaderList = [], status = 200): ExchangeEvent {
  const exchange = buildExchange("1");
  return {
    ...exchange,
    request: { ...exchange.request!, headers: requestHeaders },
    response: { ...exchange.response, status, headers: responseHeaders },
  };
}

function preflight(asked: HeaderList, allowed: HeaderList, status = 204): ExchangeEvent {
  const exchange = exchangeWith([...FROM_PAGE, ["access-control-request-method", "GET"], ...asked], [...ALLOW_PAGE, ...allowed], status);
  return { ...exchange, request: { ...exchange.request!, method: "OPTIONS" } };
}

const problemOf = (exchange: ExchangeEvent) => corsBlockOf(exchange)?.problem;

describe("corsBlockOf", () => {
  describe("quando o CORS não se aplica", () => {
    it.each<{ what: string; headers: HeaderList }>([
      { what: "sem Origin", headers: [["host", "localhost:8080"]] },
      { what: "da própria origem", headers: [["host", "localhost:8080"], ["origin", "http://localhost:8080"]] },
      { what: "da própria origem, atrás de um HTTPS", headers: [...FROM_PAGE, ["sec-fetch-site", "same-origin"]] },
      { what: "de um formulário", headers: [...FROM_PAGE, ["sec-fetch-mode", "navigate"]] },
    ])("não avisa sobre uma requisição $what", ({ headers }) => {
      expect(corsBlockOf(exchangeWith(headers))).toBeUndefined();
    });

    it("não avisa sobre um WebSocket nem sobre um 304", () => {
      expect(corsBlockOf({ ...exchangeWith(FROM_PAGE), kind: EXCHANGE_KIND.WEBSOCKET })).toBeUndefined();
      expect(corsBlockOf(exchangeWith(FROM_PAGE, [], 304))).toBeUndefined();
    });
  });

  describe("numa requisição comum", () => {
    it("percebe a falta do Access-Control-Allow-Origin, mesmo num 200", () => {
      expect(corsBlockOf(exchangeWith(FROM_PAGE))).toEqual({ problem: CORS_PROBLEM.MISSING_ALLOW_ORIGIN, origin: PAGE });
    });

    it("aceita a origem exata e o curinga", () => {
      expect(problemOf(exchangeWith(FROM_PAGE, ALLOW_PAGE))).toBeUndefined();
      expect(problemOf(exchangeWith(FROM_PAGE, [["Access-Control-Allow-Origin", "*"]]))).toBeUndefined();
    });

    it("recusa outra origem, e o campo repetido", () => {
      const other: HeaderList = [["access-control-allow-origin", "http://localhost:3000"]];

      expect(corsBlockOf(exchangeWith(FROM_PAGE, other))).toMatchObject({ problem: CORS_PROBLEM.OTHER_ORIGIN_ALLOWED, detail: "http://localhost:3000" });
      expect(problemOf(exchangeWith(FROM_PAGE, [...ALLOW_PAGE, ...ALLOW_PAGE]))).toBe(CORS_PROBLEM.OTHER_ORIGIN_ALLOWED);
    });

    it("com cookies, exige a origem pelo nome e as credenciais liberadas", () => {
      const withCookie: HeaderList = [...FROM_PAGE, ["cookie", "sid=1"]];

      expect(problemOf(exchangeWith(withCookie, [["access-control-allow-origin", "*"]]))).toBe(CORS_PROBLEM.WILDCARD_WITH_CREDENTIALS);
      expect(problemOf(exchangeWith(withCookie, ALLOW_PAGE))).toBe(CORS_PROBLEM.MISSING_ALLOW_CREDENTIALS);
      expect(problemOf(exchangeWith(withCookie, [...ALLOW_PAGE, ["access-control-allow-credentials", "true"]]))).toBeUndefined();
    });

    it("diz que o erro de CORS esconde outro quando foi o proxy que respondeu", () => {
      const exchange = exchangeWith(FROM_PAGE, [], 502);

      expect(problemOf({ ...exchange, response: { ...exchange.response, origin: RESPONSE_ORIGIN.PROXY } })).toBe(CORS_PROBLEM.HIDDEN_PROXY_ERROR);
    });
  });

  describe("no preflight", () => {
    it("percebe o OPTIONS que o backend não atende", () => {
      expect(corsBlockOf(preflight([], [], 404))).toMatchObject({ problem: CORS_PROBLEM.PREFLIGHT_REFUSED, detail: "404" });
    });

    it("confere o método, menos os que nunca precisam de liberação", () => {
      const askingFor = (method: string, allowed: HeaderList = []) => {
        const exchange = preflight([], allowed);
        const headers: HeaderList = [...FROM_PAGE, ["access-control-request-method", method]];
        return problemOf({ ...exchange, request: { ...exchange.request!, headers } });
      };

      expect(askingFor("DELETE")).toBe(CORS_PROBLEM.METHOD_NOT_ALLOWED);
      expect(askingFor("DELETE", [["access-control-allow-methods", "PUT, DELETE"]])).toBeUndefined();
      expect(askingFor("POST")).toBeUndefined();
    });

    it("diz quais cabeçalhos faltam, sem diferenciar maiúsculas", () => {
      const asked: HeaderList = [["access-control-request-headers", "content-type,x-tenant"]];

      expect(corsBlockOf(preflight(asked, [["access-control-allow-headers", "Content-Type"]]))).toMatchObject({
        problem: CORS_PROBLEM.HEADER_NOT_ALLOWED,
        detail: "x-tenant",
      });
    });

    it("não deixa o curinga liberar o Authorization", () => {
      const anyHeader: HeaderList = [["access-control-allow-headers", "*"]];

      expect(problemOf(preflight([["access-control-request-headers", "x-tenant"]], anyHeader))).toBeUndefined();
      expect(problemOf(preflight([["access-control-request-headers", "authorization"]], anyHeader))).toBe(CORS_PROBLEM.HEADER_NOT_ALLOWED);
    });
  });
});
