import {
  isComplete,
  PARSE_STATUS,
  type IncompleteResult,
  type InvalidResult,
  type ProtocolError,
} from "../../src/http/parse-result.js";

// Serve tanto para a requisição inteira (ParseResult) quanto para uma parte dela (PartResult).
interface CompleteResult {
  kind: typeof PARSE_STATUS.COMPLETE;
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
