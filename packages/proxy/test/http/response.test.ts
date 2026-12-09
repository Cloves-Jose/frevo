import { Readable } from "node:stream";
import { describe, expect, it } from "vitest";
import { CRLF, HEAD_TERMINATOR } from "../../src/http/constants.js";
import {
  hasKnownLength,
  isInMemoryBody,
  isProtocolSwitch,
  serializeHead,
  serializeSwitchHead,
  type HeadOptions,
  type HttpResponse,
  type ProtocolSwitch,
} from "../../src/http/response.js";
import { STATUS_CODE } from "../../src/http/status.js";

const HEALTHY: HttpResponse = { status: STATUS_CODE.OK, body: "ok" };
const HEALTHY_FRAMING = new Map([["content-length", "2"]]);
const KEEP_ALIVE: HeadOptions = { keepAlive: true, framingFields: HEALTHY_FRAMING };
const CLOSE: HeadOptions = { keepAlive: false, framingFields: HEALTHY_FRAMING };
const CHUNKED: HeadOptions = { keepAlive: true, framingFields: new Map([["transfer-encoding", "chunked"]]) };
const EMPTY_STREAM = (): Readable => Readable.from([]);
const TO_WEBSOCKET: ProtocolSwitch = { protocol: "websocket", takeOver: () => undefined };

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

  it("usa os campos de enquadramento recebidos", () => {
    const head = serializeHead(HEALTHY, CHUNKED);

    expect(head).toContain("transfer-encoding: chunked");
    expect(head).not.toContain("content-length");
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

    it("escreve uma linha por valor quando o campo tem vários", () => {
      const response: HttpResponse = { ...HEALTHY, headers: new Map([["set-cookie", ["a=1", "b=2"]]]) };

      expect(serializeHead(response, KEEP_ALIVE)).toContain(`set-cookie: a=1${CRLF}set-cookie: b=2${CRLF}`);
    });

    it.each([
      { header: "content-length", forged: "999" },
      { header: "transfer-encoding", forged: "chunked" },
      { header: "connection", forged: "close" },
    ])("não deixa a aplicação forjar o cabeçalho de enquadramento $header", ({ header, forged }) => {
      const response: HttpResponse = { ...HEALTHY, headers: new Map([[header, forged]]) };

      expect(serializeHead(response, KEEP_ALIVE)).not.toContain(`${header}: ${forged}`);
    });
  });

  it("não presume um Content-Type para um corpo binário", () => {
    expect(serializeHead({ status: STATUS_CODE.OK, body: Buffer.from("ok") }, KEEP_ALIVE)).not.toContain("content-type");
  });

  it("usa a reason phrase recebida no lugar da padrão", () => {
    expect(serializeHead({ status: STATUS_CODE.OK, reason: "Tudo certo", body: "" }, KEEP_ALIVE)).toMatch(/^HTTP\/1\.1 200 Tudo certo\r\n/);
  });

  it("deixa sem reason phrase um status que não conhece", () => {
    expect(serializeHead({ status: 418, body: "" }, KEEP_ALIVE)).toMatch(/^HTTP\/1\.1 418 \r\n/);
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
    { status: STATUS_CODE.BAD_GATEWAY, statusLine: "HTTP/1.1 502 Bad Gateway" },
    { status: STATUS_CODE.GATEWAY_TIMEOUT, statusLine: "HTTP/1.1 504 Gateway Timeout" },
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
    expect(isInMemoryBody({ length: 0, open: EMPTY_STREAM })).toBe(false);
  });
});

describe("hasKnownLength", () => {
  it("reconhece o stream com tamanho anunciado", () => {
    expect(hasKnownLength({ length: 0, open: EMPTY_STREAM })).toBe(true);
  });

  it("reconhece o stream sem tamanho conhecido", () => {
    expect(hasKnownLength({ open: EMPTY_STREAM })).toBe(false);
  });
});

describe("serializeSwitchHead", () => {
  it("monta o 101 anunciando o novo protocolo, sem campos de enquadramento", () => {
    expect(serializeSwitchHead(TO_WEBSOCKET)).toBe(
      ["HTTP/1.1 101 Switching Protocols", "connection: upgrade", "upgrade: websocket"].join(CRLF) + HEAD_TERMINATOR,
    );
  });

  it("mantém os cabeçalhos da aplicação, mas não o Connection dela", () => {
    const headers = new Map([["sec-websocket-accept", "s3pPLMBiTxaQ9kYGzzhZRbK+xOo="], ["connection", "keep-alive"]]);

    const head = serializeSwitchHead({ ...TO_WEBSOCKET, headers });

    expect(head).toContain("sec-websocket-accept: s3pPLMBiTxaQ9kYGzzhZRbK+xOo=");
    expect(head).not.toContain("keep-alive");
  });

  it("usa a reason phrase recebida", () => {
    expect(serializeSwitchHead({ ...TO_WEBSOCKET, reason: "Web Socket Protocol Handshake" })).toMatch(/^HTTP\/1\.1 101 Web Socket Protocol Handshake\r\n/);
  });
});

describe("isProtocolSwitch", () => {
  it.each([
    { scenario: "a troca de protocolo", response: TO_WEBSOCKET, expected: true },
    { scenario: "uma resposta HTTP", response: HEALTHY, expected: false },
  ])("reconhece $scenario", ({ response, expected }) => {
    expect(isProtocolSwitch(response)).toBe(expected);
  });
});
