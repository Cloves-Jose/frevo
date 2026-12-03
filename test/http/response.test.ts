import { Readable } from "node:stream";
import { describe, expect, it, vi } from "vitest";
import { CRLF, HEAD_TERMINATOR } from "../../src/http/constants.js";
import { isInMemoryBody, serializeHead, type HeadOptions, type HttpResponse } from "../../src/http/response.js";
import { STATUS_CODE } from "../../src/http/status.js";

const HEALTHY: HttpResponse = { status: STATUS_CODE.OK, body: "ok" };
const KEEP_ALIVE: HeadOptions = { keepAlive: true };
const CLOSE: HeadOptions = { keepAlive: false };
// Um tamanho que nenhum corpo de teste teria em memória: só faz sentido num corpo em stream.
const LARGE_STREAMED_BYTES = 1_000_000;

describe("serializeHead", () => {
  it("monta status line, cabeçalhos e a linha vazia, sem o corpo", () => {
    expect(serializeHead(HEALTHY, KEEP_ALIVE)).toBe(
      [
        "HTTP/1.1 200 OK",
        "content-type: text/plain; charset=utf-8",
        "content-length: 2",
        "connection: keep-alive",
      ].join(CRLF) + HEAD_TERMINATOR,
    );
  });

  it("anuncia o fechamento com Connection: close", () => {
    expect(serializeHead(HEALTHY, CLOSE)).toContain("connection: close");
  });

  describe("calculando o Content-Length", () => {
    it("conta bytes, e não caracteres, num corpo de texto", () => {
      // "Olá" tem 3 caracteres, mas 4 bytes em UTF-8.
      expect(serializeHead({ status: STATUS_CODE.OK, body: "Olá" }, KEEP_ALIVE)).toContain("content-length: 4");
    });

    it("usa o tamanho de um corpo binário", () => {
      const body = Buffer.from([0x00, 0xff, 0x80]);

      expect(serializeHead({ status: STATUS_CODE.OK, body }, KEEP_ALIVE)).toContain("content-length: 3");
    });

    it("usa o tamanho anunciado de um corpo em stream, sem abri-lo", () => {
      const open = vi.fn(() => Readable.from([]));

      const head = serializeHead({ status: STATUS_CODE.OK, body: { length: LARGE_STREAMED_BYTES, open } }, KEEP_ALIVE);

      expect(head).toContain(`content-length: ${LARGE_STREAMED_BYTES}`);
      expect(open).not.toHaveBeenCalled();
    });

    it("gera zero para corpo vazio", () => {
      expect(serializeHead({ status: STATUS_CODE.OK, body: "" }, KEEP_ALIVE)).toContain("content-length: 0");
    });
  });

  describe("com cabeçalhos da aplicação", () => {
    it("inclui os cabeçalhos extras da resposta", () => {
      const response: HttpResponse = { ...HEALTHY, headers: new Map([["allow", "GET, HEAD"]]) };

      expect(serializeHead(response, KEEP_ALIVE)).toContain("allow: GET, HEAD");
    });

    it("deixa a aplicação trocar o Content-Type padrão", () => {
      const response: HttpResponse = { ...HEALTHY, headers: new Map([["content-type", "text/html"]]) };
      const head = serializeHead(response, KEEP_ALIVE);

      expect(head).toContain("content-type: text/html");
      expect(head).not.toContain("text/plain");
    });

    it.each([
      { header: "content-length", forged: "999", expected: "content-length: 2" },
      { header: "connection", forged: "close", expected: "connection: keep-alive" },
    ])("não deixa a aplicação forjar o cabeçalho de enquadramento $header", ({ header, forged, expected }) => {
      const response: HttpResponse = { ...HEALTHY, headers: new Map([[header, forged]]) };
      const head = serializeHead(response, KEEP_ALIVE);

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
    { status: STATUS_CODE.INTERNAL_SERVER_ERROR, statusLine: "HTTP/1.1 500 Internal Server Error" },
    { status: STATUS_CODE.NOT_IMPLEMENTED, statusLine: "HTTP/1.1 501 Not Implemented" },
    { status: STATUS_CODE.HTTP_VERSION_NOT_SUPPORTED, statusLine: "HTTP/1.1 505 HTTP Version Not Supported" },
  ])("usa a reason phrase correta para $status", ({ status, statusLine }) => {
    expect(serializeHead({ status, body: "" }, KEEP_ALIVE).startsWith(statusLine + CRLF)).toBe(true);
  });
});

describe("isInMemoryBody", () => {
  it.each([
    { scenario: "texto", body: "ok" },
    { scenario: "Buffer", body: Buffer.from("ok") },
  ])("reconhece o corpo em $scenario como já carregado na memória", ({ body }) => {
    expect(isInMemoryBody(body)).toBe(true);
  });

  it("reconhece o corpo em stream como fora da memória", () => {
    expect(isInMemoryBody({ length: 0, open: () => Readable.from([]) })).toBe(false);
  });
});
