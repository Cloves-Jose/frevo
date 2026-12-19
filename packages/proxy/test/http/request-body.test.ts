import { describe, expect, it } from "vitest";
import { MAX_BODY_BYTES } from "../../src/http/limits.js";
import { invalid, PARSE_STATUS, type PartResult, type ProtocolError } from "../../src/http/parse-result.js";
import { chooseBodyReader } from "../../src/http/request-body.js";
import type { RequestHead } from "../../src/http/request-head.js";
import { STATUS_CODE } from "../../src/http/status.js";
import { serializeChunkedBody } from "../support/chunked.js";
import { buildRequest } from "../support/http-request.js";
import { expectComplete, expectInvalid } from "../support/parse-result.js";

const CHUNKED_BODY = Buffer.from(serializeChunkedBody(["fre", "vo"]));
const NOTHING_RECEIVED = Buffer.alloc(0);
const ONE_BYTE = 1;

type Headers = Record<string, string>;

describe("chooseBodyReader", () => {
  describe("com Content-Length", () => {
    it("aguarda o corpo com exatamente o tamanho máximo", () => {
      const head = buildRequest({ headers: { "content-length": String(MAX_BODY_BYTES) } });

      expect(readBody(head, NOTHING_RECEIVED).kind).toBe(PARSE_STATUS.INCOMPLETE);
    });

    it.each([
      { scenario: "um byte além do máximo", contentLength: String(MAX_BODY_BYTES + ONE_BYTE) },
      { scenario: "valor além da precisão de um número em JavaScript", contentLength: "99999999999999999999999" },
    ])("responde 413 antes de o corpo chegar, com $scenario", ({ contentLength }) => {
      expect(readInvalid({ "content-length": contentLength }).status).toBe(STATUS_CODE.CONTENT_TOO_LARGE);
    });
  });

  describe("com Transfer-Encoding", () => {
    it.each(["chunked", "Chunked", " chunked "])('decodifica o corpo com Transfer-Encoding "%s"', (transferEncoding) => {
      expect(readValid({ "transfer-encoding": transferEncoding })).toBe("frevo");
    });

    it("responde 400 quando também há Content-Length, a combinação usada em request smuggling", () => {
      const error = readInvalid({ "transfer-encoding": "chunked", "content-length": "5" });

      expect(error.status).toBe(STATUS_CODE.BAD_REQUEST);
    });

    it("responde 400 em HTTP/1.0, que não conhece o Transfer-Encoding", () => {
      const head = buildRequest({ version: "HTTP/1.0", headers: { "transfer-encoding": "chunked" } });

      expect(expectInvalid(readBody(head, CHUNKED_BODY)).status).toBe(STATUS_CODE.BAD_REQUEST);
    });

    it.each([
      { scenario: "chunked fora da última posição", transferEncoding: "chunked, gzip" },
      { scenario: "codificação sem chunked", transferEncoding: "gzip" },
      { scenario: "chunked repetido", transferEncoding: "chunked, chunked" },
    ])("responde 400 com $scenario, pois não há como saber onde o corpo termina", ({ transferEncoding }) => {
      expect(readInvalid({ "transfer-encoding": transferEncoding }).status).toBe(STATUS_CODE.BAD_REQUEST);
    });

    it("responde 501 para uma codificação antes do chunked que o servidor não sabe desfazer", () => {
      expect(readInvalid({ "transfer-encoding": "gzip, chunked" }).status).toBe(STATUS_CODE.NOT_IMPLEMENTED);
    });
  });
});

function readBody(head: RequestHead, received: Buffer): PartResult<Buffer> {
  const reader = chooseBodyReader(head, MAX_BODY_BYTES);
  return reader.ok ? reader.value(received) : invalid(reader.error);
}

function readValid(headers: Headers): string {
  return expectComplete(readBody(buildRequest({ headers }), CHUNKED_BODY)).value.toString();
}

function readInvalid(headers: Headers): ProtocolError {
  return expectInvalid(readBody(buildRequest({ headers }), CHUNKED_BODY));
}
