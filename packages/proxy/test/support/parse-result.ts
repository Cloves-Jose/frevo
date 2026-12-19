import { MAX_BODY_BYTES } from "../../src/http/limits.js";
import {
  isComplete,
  PARSE_STATUS,
  type IncompleteResult,
  type InvalidResult,
  type ProtocolError,
} from "../../src/http/parse-result.js";
import { RequestReader, type ParseResult } from "../../src/http/request.js";

// Serve tanto para a requisição inteira (ParseResult) quanto para uma parte dela (PartResult).
interface CompleteResult {
  kind: typeof PARSE_STATUS.COMPLETE;
}

// Uma requisição a partir de todos os seus bytes, lida de uma vez.
export function parseRequest(buffer: Buffer, maxBodyBytes = MAX_BODY_BYTES): ParseResult {
  return new RequestReader(maxBodyBytes).read(buffer);
}

export function expectComplete<Complete extends CompleteResult>(result: Complete | IncompleteResult | InvalidResult): Complete {
  if (!isComplete(result)) {
    throw new Error(`Esperava resultado completo, mas foi: ${result.kind}`);
  }
  return result;
}

export function expectInvalid(result: CompleteResult | IncompleteResult | InvalidResult): ProtocolError {
  if (result.kind !== PARSE_STATUS.INVALID) {
    throw new Error(`Esperava resultado inválido, mas foi: ${result.kind}`);
  }
  return result.error;
}
