import { CRLF } from "../../src/http/constants.js";

const HEXADECIMAL_RADIX = 16;
const LAST_CHUNK = "0" + CRLF;

// Um chunk como chega pela conexão: o tamanho em hexadecimal, contado em bytes, e os dados, cada um seguido de CRLF.
export function serializeChunk(piece: string): string {
  return Buffer.byteLength(piece).toString(HEXADECIMAL_RADIX) + CRLF + piece + CRLF;
}

// O corpo chunked inteiro: um chunk por pedaço, o último chunk, os trailers e a linha vazia que fecha a seção.
export function serializeChunkedBody(pieces: string[], trailerLines: string[] = []): string {
  const trailers = trailerLines.map((line) => line + CRLF);
  return [...pieces.map(serializeChunk), LAST_CHUNK, ...trailers, CRLF].join("");
}
