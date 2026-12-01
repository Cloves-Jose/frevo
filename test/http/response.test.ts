import { describe, expect, it } from "vitest";
import { CRLF, HEAD_TERMINATOR } from "../../src/http/constants.js";
import { serializeResponse, type HttpResponse, type SerializeOptions } from "../../src/http/response.js";
import { STATUS_CODE } from "../../src/http/status.js";

const KEEP_ALIVE_WITH_BODY: SerializeOptions = { keepAlive: true, includeBody: true };
const HEALTHY: HttpResponse = { status: STATUS_CODE.OK, body: "ok" };

describe("serializeResponse", () => {
  it("monta status line, cabeçalhos, linha vazia e corpo", () => {
    const serialized = serializeResponse(HEALTHY, KEEP_ALIVE_WITH_BODY);

    expect(serialized).toBe(
      [
        "HTTP/1.1 200 OK",
        "content-type: text/plain; charset=utf-8",
        "content-length: 2",
        "connection: keep-alive",
      ].join(CRLF) +
        HEAD_TERMINATOR +
        "ok",
    );
  });

  it("anuncia o fechamento com Connection: close", () => {
    const serialized = serializeResponse(HEALTHY, { keepAlive: false, includeBody: true });

    expect(headOf(serialized)).toContain("connection: close");
  });

  it("omite o corpo, mas mantém o Content-Length que ele teria, quando o corpo não é incluído", () => {
    const serialized = serializeResponse(HEALTHY, { keepAlive: true, includeBody: false });

    expect(serialized.endsWith(HEAD_TERMINATOR)).toBe(true);
    expect(headOf(serialized)).toContain("content-length: 2");
  });

  describe("com cabeçalhos da aplicação", () => {
    it("inclui os cabeçalhos extras da resposta", () => {
      const response: HttpResponse = { ...HEALTHY, headers: new Map([["allow", "GET, HEAD"]]) };

      expect(headOf(serializeResponse(response, KEEP_ALIVE_WITH_BODY))).toContain("allow: GET, HEAD");
    });

    it("deixa a aplicação trocar o Content-Type padrão", () => {
      const response: HttpResponse = { ...HEALTHY, headers: new Map([["content-type", "text/html"]]) };
      const head = headOf(serializeResponse(response, KEEP_ALIVE_WITH_BODY));

      expect(head).toContain("content-type: text/html");
      expect(head).not.toContain("text/plain");
    });

    it.each([
      { header: "content-length", forged: "999", expected: "content-length: 2" },
      { header: "connection", forged: "close", expected: "connection: keep-alive" },
    ])("não deixa a aplicação forjar o cabeçalho de enquadramento $header", ({ header, forged, expected }) => {
      const response: HttpResponse = { ...HEALTHY, headers: new Map([[header, forged]]) };
      const head = headOf(serializeResponse(response, KEEP_ALIVE_WITH_BODY));

      expect(head).toContain(expected);
      expect(head).not.toContain(`${header}: ${forged}`);
    });
  });

  it.each([
    { status: STATUS_CODE.OK, statusLine: "HTTP/1.1 200 OK" },
    { status: STATUS_CODE.BAD_REQUEST, statusLine: "HTTP/1.1 400 Bad Request" },
    { status: STATUS_CODE.NOT_FOUND, statusLine: "HTTP/1.1 404 Not Found" },
    { status: STATUS_CODE.METHOD_NOT_ALLOWED, statusLine: "HTTP/1.1 405 Method Not Allowed" },
    { status: STATUS_CODE.REQUEST_TIMEOUT, statusLine: "HTTP/1.1 408 Request Timeout" },
    { status: STATUS_CODE.CONTENT_TOO_LARGE, statusLine: "HTTP/1.1 413 Content Too Large" },
    {
      status: STATUS_CODE.REQUEST_HEADER_FIELDS_TOO_LARGE,
      statusLine: "HTTP/1.1 431 Request Header Fields Too Large",
    },
    { status: STATUS_CODE.NOT_IMPLEMENTED, statusLine: "HTTP/1.1 501 Not Implemented" },
    { status: STATUS_CODE.HTTP_VERSION_NOT_SUPPORTED, statusLine: "HTTP/1.1 505 HTTP Version Not Supported" },
  ])("usa a reason phrase correta para $status", ({ status, statusLine }) => {
    const serialized = serializeResponse({ status, body: "" }, KEEP_ALIVE_WITH_BODY);

    expect(serialized.startsWith(statusLine + CRLF)).toBe(true);
  });

  it("calcula o Content-Length em bytes, não em caracteres", () => {
    // "Olá" tem 3 caracteres, mas 4 bytes em UTF-8.
    const serialized = serializeResponse({ status: STATUS_CODE.OK, body: "Olá" }, KEEP_ALIVE_WITH_BODY);

    expect(headOf(serialized)).toContain("content-length: 4");
  });

  it("gera Content-Length zero para corpo vazio", () => {
    const serialized = serializeResponse({ status: STATUS_CODE.OK, body: "" }, KEEP_ALIVE_WITH_BODY);

    expect(headOf(serialized)).toContain("content-length: 0");
  });
});

function headOf(serialized: string): string {
  return serialized.split(HEAD_TERMINATOR)[0] ?? "";
}
