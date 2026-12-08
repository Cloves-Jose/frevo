import type { ProtocolError } from "./parse-result.js";
import { STATUS_CODE } from "./status.js";

// RFC 9112 §3 recomenda aceitar request lines de pelo menos 8000 octetos; 16 KiB é o padrão do Node.
export const MAX_HEAD_BYTES = 16 * 1024;
// Conta os bytes do corpo como chegam pela conexão: num corpo chunked, a moldura (tamanhos, CRLFs e trailers)
// também entra na conta, senão milhares de chunks de 1 byte custariam várias vezes o limite em memória.
export const MAX_BODY_BYTES = 1024 * 1024;
// Enquanto o proxy guarda a resposta do backend inteira antes de repassá-la, este é o teto de memória por resposta.
// Cabe um bundle de JavaScript de desenvolvimento, que costuma passar de alguns MiB.
export const MAX_RESPONSE_BODY_BYTES = 64 * 1024 * 1024;

export const BODY_TOO_LARGE = describeBodyTooLarge(MAX_BODY_BYTES);

export function describeBodyTooLarge(maxBodyBytes: number): ProtocolError {
    return { status: STATUS_CODE.CONTENT_TOO_LARGE, message: `O corpo excede o limite de ${maxBodyBytes} bytes` };
}
