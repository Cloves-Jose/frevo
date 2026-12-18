import { describe, expect, it } from "vitest";
import { CRLF } from "../../src/http/constants.js";
import {
  chooseResponseBodyDecoder,
  findDeclaredLength,
  parseResponseHead,
  type ResponseHead,
} from "../../src/http/incoming-response.js";
import type { BodyDecoder, DecodedPiece } from "../../src/http/message-body.js";
import { PARSE_STATUS } from "../../src/http/parse-result.js";
import { STATUS_CODE } from "../../src/http/status.js";
import { serializeChunkedBody } from "../support/chunked.js";
import { rawResponse } from "../support/http-response.js";
import { TEST_LOCALE } from "../support/language.js";
import { expectComplete, expectInvalid } from "../support/parse-result.js";

const GET = "GET";
const HEAD = "HEAD";
const OK_WITH_BODY = rawResponse(["HTTP/1.1 200 OK", "Content-Length: 5"], "frevo");
const ONE_BYTE = 1;

describe("parseResponseHead", () => {
  describe("com a status line", () => {
    it("interpreta versão, status e reason phrase", () => {
      const head = parseValidHead(rawResponse(["HTTP/1.1 404 Not Found", "Content-Length: 0"]));

      expect(head).toMatchObject({ version: "HTTP/1.1", status: 404, reason: "Not Found" });
    });

    it("aceita a status line sem reason phrase", () => {
      expect(parseValidHead(rawResponse(["HTTP/1.1 204"])).reason).toBe("");
    });

    it("aceita uma resposta HTTP/1.0", () => {
      expect(parseValidHead(rawResponse(["HTTP/1.0 200 OK", "Content-Length: 0"])).version).toBe("HTTP/1.0");
    });

    it.each([
      { scenario: "versão desconhecida", statusLine: "HTTP/2 200 OK" },
      { scenario: "status com dois dígitos", statusLine: "HTTP/1.1 20 OK" },
      { scenario: "status fora das classes da RFC", statusLine: "HTTP/1.1 600 Desconhecido" },
      { scenario: "linha que não é uma status line", statusLine: "GET / HTTP/1.1" },
    ])("recusa $scenario com 502", ({ statusLine }) => {
      expect(expectInvalid(parseResponseHead(rawResponse([statusLine]))).status).toBe(STATUS_CODE.BAD_GATEWAY);
    });
  });

  describe("com os cabeçalhos", () => {
    it("normaliza os nomes para minúsculas", () => {
      const head = parseValidHead(rawResponse(["HTTP/1.1 200 OK", "Content-Type: text/html", "Content-Length: 0"]));

      expect(head.headers.get("content-type")).toBe("text/html");
    });

    it("junta campos repetidos numa lista separada por vírgula", () => {
      const head = parseValidHead(rawResponse(["HTTP/1.1 200 OK", "Vary: Accept", "Vary: Origin", "Content-Length: 0"]));

      expect(head.headers.get("vary")).toBe("Accept, Origin");
    });

    it("guarda cada linha de cabeçalho como chegou, para ser repassada", () => {
      const head = parseValidHead(rawResponse(["HTTP/1.1 200 OK", "Set-Cookie: a=1", "Set-Cookie: b=2", "Content-Length: 0"]));

      expect(head.fields.filter((field) => field.name === "set-cookie").map((field) => field.value)).toEqual(["a=1", "b=2"]);
    });

    it("recusa uma linha de cabeçalho malformada", () => {
      expect(parseResponseHead(rawResponse(["HTTP/1.1 200 OK", "Sem dois pontos"])).kind).toBe(PARSE_STATUS.INVALID);
    });
  });

  describe("com a cabeça incompleta ou seguida do corpo", () => {
    it("aguarda a cabeça que ainda não chegou inteira", () => {
      expect(parseResponseHead(Buffer.from("HTTP/1.1 200 OK" + CRLF)).kind).toBe(PARSE_STATUS.INCOMPLETE);
    });

    it("conta só os bytes da cabeça, deixando o corpo para o decodificador", () => {
      expect(expectComplete(parseResponseHead(OK_WITH_BODY)).size).toBe(OK_WITH_BODY.length - Buffer.byteLength("frevo"));
    });
  });
});

describe("chooseResponseBodyDecoder", () => {
  it("recusa uma resposta informativa (1xx), que não é a resposta final", () => {
    expect(chooseDecoder(rawResponse(["HTTP/1.1 100 Continue"])).ok).toBe(false);
  });

  describe("com Content-Length", () => {
    it("lê o corpo pelo tamanho anunciado e termina nele", () => {
      expect(decodeBody(OK_WITH_BODY)).toEqual({ data: Buffer.from("frevo"), done: true });
    });

    it("entrega o que já chegou de um corpo que ainda não terminou", () => {
      const cut = OK_WITH_BODY.subarray(0, OK_WITH_BODY.length - ONE_BYTE);

      expect(decodeBody(cut)).toEqual({ data: Buffer.from("frev"), done: false });
    });

    it("deixa de fora os bytes além do tamanho anunciado", () => {
      expect(decodeBody(Buffer.concat([OK_WITH_BODY, Buffer.from("sobra")])).data.toString()).toBe("frevo");
    });

    it("não tem limite de tamanho, porque o corpo não fica na memória", () => {
      expect(chooseDecoder(rawResponse(["HTTP/1.1 200 OK", `Content-Length: ${Number.MAX_SAFE_INTEGER}`])).ok).toBe(true);
    });

    it("recusa um Content-Length que não é um número", () => {
      expect(chooseDecoder(rawResponse(["HTTP/1.1 200 OK", "Content-Length: cinco"])).ok).toBe(false);
    });
  });

  describe("com Transfer-Encoding", () => {
    it("decodifica o corpo chunked", () => {
      const raw = rawResponse(["HTTP/1.1 200 OK", "Transfer-Encoding: chunked"], serializeChunkedBody(["fre", "vo"]));

      expect(decodeBody(raw)).toEqual({ data: Buffer.from("frevo"), done: true });
    });

    it.each([
      { scenario: "junto com Content-Length", headLines: ["Transfer-Encoding: chunked", "Content-Length: 5"] },
      { scenario: "com outra codificação além do chunked", headLines: ["Transfer-Encoding: gzip, chunked"] },
    ])("recusa a resposta $scenario", ({ headLines }) => {
      expect(chooseDecoder(rawResponse(["HTTP/1.1 200 OK", ...headLines])).ok).toBe(false);
    });
  });

  describe("sem Content-Length nem Transfer-Encoding", () => {
    const untilClose = rawResponse(["HTTP/1.1 200 OK"], "frevo");

    it("entrega tudo o que chega, sem nunca terminar pelos bytes", () => {
      expect(decodeBody(untilClose)).toEqual({ data: Buffer.from("frevo"), done: false });
    });

    it("termina o corpo quando a conexão fecha", () => {
      expect(expectDecoder(untilClose).endsAtClose).toBe(true);
    });
  });

  describe("com respostas que nunca têm corpo", () => {
    it("termina o corpo logo na cabeça da resposta a HEAD, mesmo com Content-Length", () => {
      expect(decodeBody(rawResponse(["HTTP/1.1 200 OK", "Content-Length: 5"]), HEAD)).toEqual({ data: Buffer.alloc(0), done: true });
    });

    it.each(["204 No Content", "304 Not Modified"])("termina o corpo logo na cabeça para %s", (status) => {
      expect(decodeBody(rawResponse([`HTTP/1.1 ${status}`])).done).toBe(true);
    });
  });

  it.each([
    { scenario: "com Content-Length", raw: OK_WITH_BODY },
    { scenario: "chunked", raw: rawResponse(["HTTP/1.1 200 OK", "Transfer-Encoding: chunked"]) },
  ])("trata como corte o fechamento da conexão antes do fim de um corpo $scenario", ({ raw }) => {
    expect(expectDecoder(raw).endsAtClose).toBe(false);
  });
});

describe("findDeclaredLength", () => {
  it("devolve o tamanho anunciado pelo Content-Length", () => {
    expect(findDeclaredLength(parseValidHead(OK_WITH_BODY))).toBe(5);
  });

  it.each([
    { scenario: "sem Content-Length", headLines: [] },
    { scenario: "com Transfer-Encoding", headLines: ["Transfer-Encoding: chunked"] },
    { scenario: "com um Content-Length inválido", headLines: ["Content-Length: cinco"] },
  ])("não anuncia tamanho $scenario", ({ headLines }) => {
    expect(findDeclaredLength(parseValidHead(rawResponse(["HTTP/1.1 200 OK", ...headLines])))).toBeUndefined();
  });
});

function parseValidHead(raw: Buffer): ResponseHead {
  return expectComplete(parseResponseHead(raw)).value;
}

function chooseDecoder(raw: Buffer, requestMethod = GET): ReturnType<typeof chooseResponseBodyDecoder> {
  return chooseResponseBodyDecoder(parseValidHead(raw), requestMethod);
}

function expectDecoder(raw: Buffer, requestMethod = GET): BodyDecoder {
  const decoder = chooseDecoder(raw, requestMethod);
  if (!decoder.ok) {
    throw new Error(`Decodificador recusado: ${decoder.error.message[TEST_LOCALE]}`);
  }
  return decoder.value;
}

// Decodifica de uma vez os bytes que vieram depois da cabeça.
function decodeBody(raw: Buffer, requestMethod = GET): DecodedPiece {
  const bodyStart = expectComplete(parseResponseHead(raw)).size;
  const piece = expectDecoder(raw, requestMethod).decode(raw.subarray(bodyStart));
  if (!piece.ok) {
    throw new Error(`Corpo recusado: ${piece.error.message[TEST_LOCALE]}`);
  }
  return piece.value;
}
