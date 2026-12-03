// RFC 9112 §3 recomenda aceitar request lines de pelo menos 8000 octetos; 16 KiB é o padrão do Node.
export const MAX_HEAD_BYTES = 16 * 1024;
export const MAX_BODY_BYTES = 1024 * 1024;
