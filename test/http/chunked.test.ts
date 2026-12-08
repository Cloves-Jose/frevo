import { describe, expect, it } from "vitest";
import { decodeChunkedBody, encodeChunk, LAST_CHUNK } from "../../src/http/chunked.js";
import { CRLF } from "../../src/http/constants.js";
import { MAX_BODY_BYTES } from "../../src/http/limits.js";
import { isComplete, PARSE_STATUS, type ProtocolError } from "../../src/http/parse-result.js";
import { STATUS_CODE } from "../../src/http/status.js";
import { serializeChunk, serializeChunkedBody } from "../support/chunked.js";
import { expectComplete, expectInvalid } from "../support/parse-result.js";

const NEXT_REQUEST = "GET /health HTTP/1.1" + CRLF;
const TRAILER_LINE = "X-Checksum: abc";
const HALF_BODY_LIMIT = MAX_BODY_BYTES / 2;
const HALF_LIMIT_PIECE = "a".repeat(HALF_BODY_LIMIT);
const ONE_BYTE = 1;
const TWICE_THE_BODY_LIMIT = 2 * MAX_BODY_BYTES;
const HEXADECIMAL_RADIX = 16;
// 26 bytes: "1a" em hexadecimal, com uma letra, que um tamanho decimal não teria.
const HEXADECIMAL_CHUNK_BYTES = 26;

describe("decodeChunkedBody", () => {
  describe("com corpo completo", () => {
    it("decodifica um único chunk", () => {
      expect(decodeValid(serializeChunkedBody(["frevo"]))).toBe("frevo");
    });

    it("junta os dados de vários chunks na ordem em que chegaram", () => {
      expect(decodeValid(serializeChunkedBody(["fre", "vo", " no passo"]))).toBe("frevo no passo");
    });

    it("devolve corpo vazio quando só há o último chunk", () => {
      expect(decodeValid(serializeChunkedBody([]))).toBe("");
    });

    it.each(["a", "A"])("lê o tamanho em hexadecimal, com o dígito %s", (sizeDigit) => {
      expect(decodeValid(`${sizeDigit}${CRLF}0123456789${CRLF}0${CRLF}${CRLF}`)).toBe("0123456789");
    });

    it("conta o tamanho do chunk em bytes, e não em caracteres", () => {
      // "á" ocupa 2 bytes em UTF-8: são 4 caracteres, mas 5 bytes.
      expect(decodeValid(`5${CRLF}olá!${CRLF}0${CRLF}${CRLF}`)).toBe("olá!");
    });

    it("ignora as extensões de chunk", () => {
      expect(decodeValid(`5;nome=valor${CRLF}frevo${CRLF}0 ;fim${CRLF}${CRLF}`)).toBe("frevo");
    });

    it("descarta os trailers", () => {
      expect(decodeValid(serializeChunkedBody(["frevo"], [TRAILER_LINE]))).toBe("frevo");
    });
  });

  describe("com bytes da próxima requisição no buffer", () => {
    it.each([
      { scenario: "sem trailers", trailerLines: [] },
      { scenario: "com trailers", trailerLines: [TRAILER_LINE] },
    ])("consome só os bytes do corpo codificado, $scenario", ({ trailerLines }) => {
      const body = serializeChunkedBody(["frevo"], trailerLines);

      const result = expectComplete(decodeChunkedBody(Buffer.from(body + NEXT_REQUEST)));

      expect(result.size).toBe(Buffer.byteLength(body));
    });
  });

  describe("com corpo incompleto", () => {
    it("aguarda o restante, seja qual for o ponto em que os bytes foram cortados", () => {
      const raw = Buffer.from(serializeChunkedBody(["fre", "vo"], [TRAILER_LINE]));
      const cutLengths = Array.from({ length: raw.length }, (_, length) => length);

      const kinds = cutLengths.map((length) => decodeChunkedBody(raw.subarray(0, length)).kind);

      expect(new Set(kinds)).toEqual(new Set([PARSE_STATUS.INCOMPLETE]));
    });
  });

  describe("com corpo malformado", () => {
    it.each([
      { scenario: "tamanho que não é hexadecimal", raw: `xyz${CRLF}` },
      { scenario: "tamanho vazio", raw: `${CRLF}frevo${CRLF}` },
      { scenario: "tamanho negativo", raw: `-5${CRLF}frevo${CRLF}` },
      { scenario: "espaço depois do tamanho, sem extensão", raw: `5 ${CRLF}frevo${CRLF}` },
      { scenario: "dados maiores que o tamanho anunciado", raw: `3${CRLF}frevo${CRLF}` },
    ])("responde 400 com $scenario", ({ raw }) => {
      expect(decodeInvalid(raw).status).toBe(STATUS_CODE.BAD_REQUEST);
    });
  });

  describe("com limite de tamanho do corpo", () => {
    it("aceita um corpo grande dentro do limite", () => {
      expect(decodeValid(serializeChunkedBody([HALF_LIMIT_PIECE]))).toHaveLength(HALF_BODY_LIMIT);
    });

    it("responde 413 quando o chunk anunciado não cabe no limite, antes de os dados chegarem", () => {
      const sizeLine = (MAX_BODY_BYTES + ONE_BYTE).toString(HEXADECIMAL_RADIX) + CRLF;

      expect(decodeInvalid(sizeLine).status).toBe(STATUS_CODE.CONTENT_TOO_LARGE);
    });

    it("aceita um corpo acima do limite padrão quando recebe um limite maior", () => {
      const raw = Buffer.from(serializeChunk(HALF_LIMIT_PIECE) + serializeChunkedBody([HALF_LIMIT_PIECE]));

      expect(isComplete(decodeChunkedBody(raw, TWICE_THE_BODY_LIMIT))).toBe(true);
    });

    it("responde 413 quando a soma dos chunks passa do limite", () => {
      const raw = serializeChunk(HALF_LIMIT_PIECE) + serializeChunk(HALF_LIMIT_PIECE);

      expect(decodeInvalid(raw).status).toBe(STATUS_CODE.CONTENT_TOO_LARGE);
    });

    it.each([
      { scenario: "uma linha de tamanho", start: "5;" },
      { scenario: "a seção de trailers", start: `0${CRLF}X-Padding: ` },
    ])("responde 413 para $scenario que não termina antes do limite", ({ start }) => {
      const raw = start.padEnd(MAX_BODY_BYTES + ONE_BYTE, "a");

      expect(decodeInvalid(raw).status).toBe(STATUS_CODE.CONTENT_TOO_LARGE);
    });
  });
});

describe("encodeChunk", () => {
  it("anuncia o tamanho dos dados em hexadecimal", () => {
    expect(encodeChunk(Buffer.alloc(HEXADECIMAL_CHUNK_BYTES, "a")).toString()).toBe(`1a${CRLF}${"a".repeat(HEXADECIMAL_CHUNK_BYTES)}${CRLF}`);
  });

  it("não gera chunk para dados vazios, que seriam lidos como o último chunk", () => {
    expect(encodeChunk(Buffer.alloc(0))).toHaveLength(0);
  });

  it("produz chunks que o decodificador lê de volta", () => {
    const encoded = Buffer.concat([encodeChunk(Buffer.from("fre")), encodeChunk(Buffer.from("vo")), Buffer.from(LAST_CHUNK)]);

    expect(decodeValid(encoded.toString())).toBe("frevo");
  });
});

function decodeValid(raw: string): string {
  return expectComplete(decodeChunkedBody(Buffer.from(raw))).value.toString();
}

function decodeInvalid(raw: string): ProtocolError {
  return expectInvalid(decodeChunkedBody(Buffer.from(raw)));
}
