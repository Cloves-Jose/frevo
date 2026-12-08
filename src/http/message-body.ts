import { succeed, type Result } from "../shared/result.js";
import { HEADER } from "./constants.js";
import { completePart, failWith, INCOMPLETE, type PartResult, type ProtocolError } from "./parse-result.js";
import { decodeForMessage } from "./received-text.js";
import { STATUS_CODE } from "./status.js";

const NO_BODY_LENGTH = 0;
const DIGITS_PATTERN = /^\d+$/;
const TRANSFER_CODING_SEPARATOR = ",";

// Lê o corpo a partir dos bytes que vêm depois da cabeça, cada um com o seu enquadramento.
export type BodyReader = (received: Buffer) => PartResult<Buffer>;

export function createFixedLengthReader(length: number): BodyReader {
    return (received) => (received.length < length ? INCOMPLETE : completePart(received.subarray(0, length), length));
}

export function parseContentLength(headers: Map<string, string>): Result<number, ProtocolError> {
    const contentLengthValue = headers.get(HEADER.CONTENT_LENGTH);
    if (contentLengthValue === undefined) {
        return succeed(NO_BODY_LENGTH);
    }

    // RFC 9112 §6.2: Content-Length é só dígitos; Number() aceitaria "1e3", "0x10" e " 5 ".
    if (!DIGITS_PATTERN.test(contentLengthValue)) {
        return failWith(STATUS_CODE.BAD_REQUEST, `Content-Length inválido: "${decodeForMessage(contentLengthValue)}"`);
    }

    return succeed(Number(contentLengthValue));
}

export function parseTransferCodings(transferEncoding: string): string[] {
    return transferEncoding.split(TRANSFER_CODING_SEPARATOR).map((coding) => coding.trim().toLowerCase());
}
