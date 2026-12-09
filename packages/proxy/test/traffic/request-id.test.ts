import { describe, expect, it } from "vitest";
import { resolveRequestId, withRequestId, withRequestIdHeader } from "../../src/traffic/request-id.js";
import { buildRequest } from "../support/http-request.js";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

describe("resolveRequestId", () => {
  it("gera um UUID quando o cliente não enviou um identificador", () => {
    expect(resolveRequestId(buildRequest())).toMatch(UUID_PATTERN);
  });

  it("gera um identificador diferente a cada requisição", () => {
    expect(resolveRequestId(buildRequest())).not.toBe(resolveRequestId(buildRequest()));
  });

  it("mantém o identificador enviado pelo cliente", () => {
    expect(resolveRequestId(buildRequest({ headers: { "x-request-id": "01J9ZQ3K7RXA:front/42" } }))).toBe("01J9ZQ3K7RXA:front/42");
  });

  it.each([
    { scenario: "repetido (combinado com vírgula)", value: "um, outro" },
    { scenario: "com espaço", value: "um outro" },
    { scenario: "vazio", value: "" },
    { scenario: "longo demais", value: "a".repeat(201) },
  ])("troca por um novo o identificador $scenario", ({ value }) => {
    expect(resolveRequestId(buildRequest({ headers: { "x-request-id": value } }))).toMatch(UUID_PATTERN);
  });
});

describe("withRequestId", () => {
  it("acrescenta o identificador sem perder os outros campos", () => {
    const request = withRequestId(buildRequest({ headers: { host: "localhost" } }), "abc");

    expect(Object.fromEntries(request.headers)).toEqual({ host: "localhost", "x-request-id": "abc" });
  });

  it("substitui o identificador recusado", () => {
    expect(withRequestId(buildRequest({ headers: { "x-request-id": "um, outro" } }), "abc").headers.get("x-request-id")).toBe("abc");
  });
});

describe("withRequestIdHeader", () => {
  it("devolve o identificador na resposta, sem perder os outros campos", () => {
    const response = withRequestIdHeader({ status: 200, headers: new Map([["content-type", "text/plain"]]), body: "" }, "abc");

    expect(Object.fromEntries(response.headers ?? [])).toEqual({ "content-type": "text/plain", "x-request-id": "abc" });
  });
});
