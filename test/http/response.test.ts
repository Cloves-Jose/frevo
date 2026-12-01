import { describe, expect, it } from "vitest";
import { CRLF, HEAD_TERMINATOR } from "../../src/http/constants.js";
import { buildResponse, STATUS_CODE } from "../../src/http/response.js";

describe("buildResponse", () => {
  it("monta status line, cabeçalhos, linha vazia e corpo", () => {
    const response = buildResponse(STATUS_CODE.OK, "ok");

    expect(response).toBe(
      ["HTTP/1.1 200 OK", "content-type: text/plain; charset=utf-8", "content-length: 2"].join(CRLF) +
        HEAD_TERMINATOR +
        "ok",
    );
  });

  it.each([
    { statusCode: STATUS_CODE.OK, statusLine: "HTTP/1.1 200 OK" },
    { statusCode: STATUS_CODE.BAD_REQUEST, statusLine: "HTTP/1.1 400 Bad Request" },
    { statusCode: STATUS_CODE.NOT_FOUND, statusLine: "HTTP/1.1 404 Not Found" },
  ])("usa a reason phrase correta para $statusCode", ({ statusCode, statusLine }) => {
    const response = buildResponse(statusCode, "");

    expect(response.startsWith(statusLine + CRLF)).toBe(true);
  });

  it("calcula o Content-Length em bytes, não em caracteres", () => {
    // "Olá" tem 3 caracteres, mas 4 bytes em UTF-8.
    const response = buildResponse(STATUS_CODE.OK, "Olá");

    expect(response).toContain("content-length: 4" + CRLF);
  });

  it("gera Content-Length zero para corpo vazio", () => {
    const response = buildResponse(STATUS_CODE.OK, "");

    expect(response.endsWith("content-length: 0" + HEAD_TERMINATOR)).toBe(true);
  });
});
