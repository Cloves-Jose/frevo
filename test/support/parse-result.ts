import { PARSE_STATUS, type ProtocolError } from "../../src/http/parse-result.js";
import type { ParseResult } from "../../src/http/request.js";

type CompleteResult = Extract<ParseResult, { kind: typeof PARSE_STATUS.COMPLETE }>;

export function expectComplete(result: ParseResult): CompleteResult {
  if (result.kind !== PARSE_STATUS.COMPLETE) {
    throw new Error(`Esperava requisição completa, mas o resultado foi: ${result.kind}`);
  }
  return result;
}

export function expectInvalid(result: ParseResult): ProtocolError {
  if (result.kind !== PARSE_STATUS.INVALID) {
    throw new Error(`Esperava requisição inválida, mas o resultado foi: ${result.kind}`);
  }
  return result.error;
}
