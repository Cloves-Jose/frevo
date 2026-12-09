import { HEAD_ENCODING } from "./constants.js";

const MESSAGE_ENCODING = "utf8";

// A cabeça é lida em latin1, um caractere por byte, mas quem a enviou quase sempre escreveu UTF-8: "ação" chega
// como "aÃ§Ã£o". Para citar o texto recebido numa mensagem, os mesmos bytes são lidos de novo como UTF-8; um byte
// que não forma UTF-8 válido vira "�", e a mensagem continua legível.
export function decodeForMessage(receivedText: string): string {
    return Buffer.from(receivedText, HEAD_ENCODING).toString(MESSAGE_ENCODING);
}
