import { fail, succeed, type Result } from "../shared/result.js";
import { decodeChunkedBody } from "./chunked.js";
import { HEADER, HTTP_VERSION, TRANSFER_CODING } from "./constants.js";
import { describeBodyTooLarge, MAX_BODY_BYTES } from "./limits.js";
import { createFixedLengthReader, parseContentLength, parseTransferCodings, type BodyReader } from "./message-body.js";
import { failWith, invalid, type PartResult, type ProtocolError } from "./parse-result.js";
import type { RequestHead } from "./request-head.js";
import { STATUS_CODE } from "./status.js";

// "received" começa logo depois da cabeça; bytes além do corpo pertencem à próxima requisição (pipelining)
// e continuam no buffer.
export function readBody(head: RequestHead, received: Buffer, maxBodyBytes = MAX_BODY_BYTES): PartResult<Buffer> {
    const reader = chooseBodyReader(head, maxBodyBytes);
    return reader.ok ? reader.value(received) : invalid(reader.error);
}

// RFC 9112 §6.3: a cabeça decide como o corpo é delimitado. A escolha acontece só aqui, e cada forma vira
// um leitor com a mesma assinatura.
function chooseBodyReader(head: RequestHead, maxBodyBytes: number): Result<BodyReader, ProtocolError> {
    const transferEncoding = head.headers.get(HEADER.TRANSFER_ENCODING);
    if (transferEncoding === undefined) {
        return chooseFixedLengthReader(head.headers, maxBodyBytes);
    }

    const framing = checkChunkedFraming(head, transferEncoding);
    return framing.ok ? succeed((received) => decodeChunkedBody(received, maxBodyBytes)) : framing;
}

function checkChunkedFraming(head: RequestHead, transferEncoding: string): Result<void, ProtocolError> {
    // RFC 9112 §6.1: o Transfer-Encoding não existia no HTTP/1.0; vindo de um cliente 1.0, o enquadramento é suspeito.
    if (head.version === HTTP_VERSION.V1_0) {
        return failWith(STATUS_CODE.BAD_REQUEST, "Transfer-Encoding não é permitido em HTTP/1.0");
    }
    // RFC 9112 §6.3: com os dois, cada intermediário pode escolher um deles e enxergar outra fronteira entre
    // as requisições (request smuggling). Recusar é mais seguro que ignorar o Content-Length.
    if (head.headers.has(HEADER.CONTENT_LENGTH)) {
        return failWith(STATUS_CODE.BAD_REQUEST, "Transfer-Encoding e Content-Length na mesma requisição");
    }

    return checkTransferCodings(parseTransferCodings(transferEncoding));
}

// RFC 9112 §6.3: se o chunked não é a última codificação, não há como saber onde o corpo termina (400).
// Antes dele pode vir outra codificação, como gzip, que este servidor não sabe desfazer (501).
function checkTransferCodings(codings: string[]): Result<void, ProtocolError> {
    if (!isChunkedOnlyAtTheEnd(codings)) {
        return failWith(STATUS_CODE.BAD_REQUEST, "Transfer-Encoding sem chunked como última codificação");
    }
    if (codings.length > 1) {
        return failWith(STATUS_CODE.NOT_IMPLEMENTED, "Codificação de transferência antes do chunked não suportada");
    }

    return succeed(undefined);
}

// A primeira ocorrência ser a última garante, de uma vez, que o chunked está no fim e não se repete (RFC 9112 §6.1).
function isChunkedOnlyAtTheEnd(codings: string[]): boolean {
    return codings.indexOf(TRANSFER_CODING.CHUNKED) === codings.length - 1;
}

function chooseFixedLengthReader(headers: Map<string, string>, maxBodyBytes: number): Result<BodyReader, ProtocolError> {
    const contentLength = parseContentLength(headers);
    if (!contentLength.ok) {
        return contentLength;
    }
    // Rejeitar antes de o corpo chegar impede que um Content-Length enorme faça o buffer da conexão crescer sem limite.
    if (contentLength.value > maxBodyBytes) {
        return fail(describeBodyTooLarge(maxBodyBytes));
    }

    return succeed(createFixedLengthReader(contentLength.value));
}
