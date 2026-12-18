import { HTTP_MESSAGES } from "./messages.js";
import type { ProtocolError } from "./parse-result.js";
import { STATUS_CODE } from "./status.js";

// RFC 9112 §3 recomenda aceitar request lines de pelo menos 8000 octetos; 16 KiB é o padrão do Node.
export const MAX_HEAD_BYTES = 16 * 1024;
// O padrão, trocado pelo maxBody do frevo.config.ts. Conta os bytes do corpo como chegam pela conexão: num corpo chunked, a moldura (tamanhos, CRLFs e trailers)
// também entra na conta, senão milhares de chunks de 1 byte custariam várias vezes o limite em memória.
export const MAX_BODY_BYTES = 1024 * 1024;

export function describeBodyTooLarge(maxBodyBytes: number): ProtocolError {
    return { status: STATUS_CODE.CONTENT_TOO_LARGE, message: HTTP_MESSAGES.bodyTooLarge(maxBodyBytes) };
}
