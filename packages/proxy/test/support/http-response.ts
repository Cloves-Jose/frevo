import { HEAD_TERMINATOR } from "../../src/http/constants.js";
import { rawRequest } from "./http-request.js";

const STATUS_CODE_PATTERN = /^HTTP\/1\.1 (\d{3})/;
// Lookahead: divide antes de cada status line, sem consumi-la, para que cada parte seja uma resposta inteira.
const RESPONSE_START_PATTERN = /(?=HTTP\/1\.1 \d{3})/;

// RFC 9112 §2.1: a resposta tem a mesma moldura da requisição; só a primeira linha muda.
export function rawResponse(headLines: string[], body = ""): Buffer {
  return rawRequest(headLines, body);
}

export function splitResponses(received: string): string[] {
  return received.split(RESPONSE_START_PATTERN).filter(Boolean);
}

export function statusOf(response: string): string {
  return STATUS_CODE_PATTERN.exec(response)?.[1] ?? "";
}

export function bodyOf(response: string): string {
  return response.slice(response.indexOf(HEAD_TERMINATOR) + HEAD_TERMINATOR.length);
}
