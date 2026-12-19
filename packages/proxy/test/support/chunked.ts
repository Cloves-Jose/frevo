import { createChunkedReader } from "../../src/http/chunked.js";
import { CRLF } from "../../src/http/constants.js";
import { MAX_BODY_BYTES } from "../../src/http/limits.js";
import type { PartResult } from "../../src/http/parse-result.js";

const HEXADECIMAL_RADIX = 16;
const LAST_CHUNK = "0" + CRLF;

// O corpo a partir de tudo o que chegou depois da cabeça, lido de uma vez.
export function decodeChunkedBody(received: Buffer, maxBodyBytes = MAX_BODY_BYTES): PartResult<Buffer> {
  return createChunkedReader(maxBodyBytes)(received);
}

// Um chunk como chega pela conexão: o tamanho em hexadecimal, contado em bytes, e os dados, cada um seguido de CRLF.
export function serializeChunk(piece: string): string {
  return Buffer.byteLength(piece).toString(HEXADECIMAL_RADIX) + CRLF + piece + CRLF;
}

// O corpo chunked inteiro: um chunk por pedaço, o último chunk, os trailers e a linha vazia que fecha a seção.
export function serializeChunkedBody(pieces: string[], trailerLines: string[] = []): string {
  const trailers = trailerLines.map((line) => line + CRLF);
  return [...pieces.map(serializeChunk), LAST_CHUNK, ...trailers, CRLF].join("");
}
