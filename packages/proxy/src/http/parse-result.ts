import type { LocalizedText } from "../shared/localized-text.js";
import { fail, type Failure } from "../shared/result.js";
import type { StatusCode } from "./status.js";

export const PARSE_STATUS = {
    COMPLETE: "complete",
    INCOMPLETE: "incomplete",
    INVALID: "invalid",
} as const;

export interface ProtocolError {
    status: StatusCode;
    message: LocalizedText;
}

export interface IncompleteResult {
    kind: typeof PARSE_STATUS.INCOMPLETE;
}

export interface InvalidResult {
    kind: typeof PARSE_STATUS.INVALID;
    error: ProtocolError;
}

// Um pedaço da mensagem (a cabeça, o corpo) já lido por inteiro, e quantos bytes ele ocupava no buffer.
export interface CompletePart<Value> {
    kind: typeof PARSE_STATUS.COMPLETE;
    value: Value;
    size: number;
}

export type PartResult<Value> = CompletePart<Value> | IncompleteResult | InvalidResult;

export const INCOMPLETE: IncompleteResult = { kind: PARSE_STATUS.INCOMPLETE };

export function isComplete<Complete extends { kind: typeof PARSE_STATUS.COMPLETE }>(
    result: Complete | IncompleteResult | InvalidResult,
): result is Complete {
    return result.kind === PARSE_STATUS.COMPLETE;
}

export function completePart<Value>(value: Value, size: number): CompletePart<Value> {
    return { kind: PARSE_STATUS.COMPLETE, value, size };
}

export function invalid(error: ProtocolError): InvalidResult {
    return { kind: PARSE_STATUS.INVALID, error };
}

export function failWith(status: StatusCode, message: LocalizedText): Failure<ProtocolError> {
    return fail({ status, message });
}
