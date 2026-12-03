import { succeed, type Result } from "../shared/result.js";
import { HEADER } from "./constants.js";
import { MAX_BODY_BYTES } from "./limits.js";
import { completePart, failWith, INCOMPLETE, invalid, type PartResult, type ProtocolError } from "./parse-result.js";
import type { RequestHead } from "./request-head.js";
import { STATUS_CODE } from "./status.js";

const NO_BODY_LENGTH = 0;
const DIGITS_PATTERN = /^\d+$/;

// "received" começa logo depois da cabeça; bytes além do corpo pertencem à próxima requisição (pipelining)
// e continuam no buffer.
export function readBody(head: RequestHead, received: Buffer): PartResult<Buffer> {
    const bodyLength = parseBodyLength(head.headers);
    if (!bodyLength.ok) {
        return invalid(bodyLength.error);
    }
    if (received.length < bodyLength.value) {
        return INCOMPLETE;
    }

    return completePart(received.subarray(0, bodyLength.value), bodyLength.value);
}

function parseBodyLength(headers: Map<string, string>): Result<number, ProtocolError> {
    // RFC 9112 §6.1: sem entender a codificação, ignorar o Transfer-Encoding e usar o Content-Length abriria brecha para request smuggling.
    if (headers.has(HEADER.TRANSFER_ENCODING)) {
        return failWith(STATUS_CODE.NOT_IMPLEMENTED, "Transfer-Encoding não suportado");
    }

    const contentLength = parseContentLength(headers);
    if (!contentLength.ok) {
        return contentLength;
    }
    // Rejeitar antes de o corpo chegar impede que um Content-Length enorme faça o buffer da conexão crescer sem limite.
    if (contentLength.value > MAX_BODY_BYTES) {
        return failWith(STATUS_CODE.CONTENT_TOO_LARGE, `O corpo excede o limite de ${MAX_BODY_BYTES} bytes`);
    }

    return contentLength;
}

function parseContentLength(headers: Map<string, string>): Result<number, ProtocolError> {
    const contentLengthValue = headers.get(HEADER.CONTENT_LENGTH);
    if (contentLengthValue === undefined) {
        return succeed(NO_BODY_LENGTH);
    }

    // RFC 9112 §6.2: Content-Length é só dígitos; Number() aceitaria "1e3", "0x10" e " 5 ".
    if (!DIGITS_PATTERN.test(contentLengthValue)) {
        return failWith(STATUS_CODE.BAD_REQUEST, `Content-Length inválido: "${contentLengthValue}"`);
    }

    return succeed(Number(contentLengthValue));
}
