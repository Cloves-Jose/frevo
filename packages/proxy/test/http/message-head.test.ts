import { describe, expect, it } from "vitest";
import { parseResponseHead } from "../../src/http/incoming-response.js";
import { STATUS_CODE } from "../../src/http/status.js";
import { HOST, rawRequest } from "../support/http-request.js";
import { rawResponse } from "../support/http-response.js";
import { TEST_LOCALE } from "../support/language.js";
import { expectInvalid, parseRequest } from "../support/parse-result.js";

// RFC 9110 §5.5: quem trata um LF sozinho como fim de linha veria aqui um cabeçalho que o frevo não viu.
const SMUGGLED_FIELD = "X: a\nTransfer-Encoding: chunked";

describe("a cabeça de uma mensagem", () => {
  it.each([
    { scenario: "um LF sozinho num cabeçalho", lines: ["GET / HTTP/1.1", HOST, SMUGGLED_FIELD] },
    { scenario: "um CR sozinho num cabeçalho", lines: ["GET / HTTP/1.1", HOST, "X: a\rb"] },
    { scenario: "um NUL num cabeçalho", lines: ["GET / HTTP/1.1", HOST, "X: a\0b"] },
    { scenario: "um LF sozinho no alvo", lines: ["GET /a\nX:b HTTP/1.1", HOST] },
    { scenario: "um LF sozinho logo antes do fim da linha", lines: ["GET / HTTP/1.1", HOST, "X: a\n"] },
  ])("é recusada com 400 numa requisição com $scenario", ({ lines }) => {
    const error = expectInvalid(parseRequest(rawRequest(lines)));

    expect(error.status).toBe(STATUS_CODE.BAD_REQUEST);
    expect(error.message[TEST_LOCALE]).toContain("quebra de linha solta");
  });

  it("é recusada também na resposta de um backend", () => {
    const error = expectInvalid(parseResponseHead(rawResponse(["HTTP/1.1 200 OK", SMUGGLED_FIELD])));

    expect(error.message[TEST_LOCALE]).toContain("quebra de linha solta");
  });
});
