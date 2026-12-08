import type { Result } from "../shared/result.js";
import { HEAD_TERMINATOR, NOT_FOUND_INDEX } from "./constants.js";
import { MAX_HEAD_BYTES } from "./limits.js";
import { completePart, INCOMPLETE, invalid, type PartResult, type ProtocolError } from "./parse-result.js";
import { STATUS_CODE } from "./status.js";

// latin1 mapeia cada byte em exatamente um caractere, então a decodificação nunca falha.
const HEAD_ENCODING = "latin1";
const HEAD_TERMINATOR_BYTES = Buffer.from(HEAD_TERMINATOR);

const HEAD_TOO_LARGE: ProtocolError = {
    status: STATUS_CODE.REQUEST_HEADER_FIELDS_TOO_LARGE,
    message: `A cabeça da mensagem excede o limite de ${MAX_HEAD_BYTES} bytes`,
};

// Interpreta o texto da cabeça, já sem a linha vazia que a encerra.
export type HeadParser<Head> = (headText: string) => Result<Head, ProtocolError>;

// RFC 9112 §2.1: requisição e resposta têm a mesma moldura (primeira linha, campos, linha vazia); só a
// primeira linha muda, e por isso cada uma traz o seu parser.
export function readMessageHead<Head>(buffer: Buffer, parseHead: HeadParser<Head>): PartResult<Head> {
    const headEnd = buffer.indexOf(HEAD_TERMINATOR_BYTES);
    if (headEnd === NOT_FOUND_INDEX) {
        return classifyUnfinishedHead(buffer);
    }

    const headSize = headEnd + HEAD_TERMINATOR_BYTES.length;
    if (headSize > MAX_HEAD_BYTES) {
        return invalid(HEAD_TOO_LARGE);
    }

    const head = parseHead(buffer.subarray(0, headEnd).toString(HEAD_ENCODING));
    return head.ok ? completePart(head.value, headSize) : invalid(head.error);
}

// Sem esse limite, quem nunca envia a linha vazia faria o buffer da conexão crescer até esgotar a memória.
function classifyUnfinishedHead<Head>(buffer: Buffer): PartResult<Head> {
    return buffer.length >= MAX_HEAD_BYTES ? invalid(HEAD_TOO_LARGE) : INCOMPLETE;
}
