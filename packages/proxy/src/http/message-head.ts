import type { Result } from "../shared/result.js";
import { HEAD_ENCODING, HEAD_TERMINATOR, NOT_FOUND_INDEX } from "./constants.js";
import { MAX_HEAD_BYTES } from "./limits.js";
import { HTTP_MESSAGES } from "./messages.js";
import { completePart, INCOMPLETE, invalid, type PartResult, type ProtocolError } from "./parse-result.js";
import { STATUS_CODE } from "./status.js";

const HEAD_TERMINATOR_BYTES = Buffer.from(HEAD_TERMINATOR);

// RFC 9110 §5.5: um CR ou um LF fora do par CRLF, ou um NUL. Outro servidor pode ler ali um fim de linha, e então um
// cabeçalho que o frevo não viu (request smuggling e response splitting).
const STRAY_LINE_BREAK_PATTERN = /\r(?!\n)|(?<!\r)\n|\0/;

const STRAY_LINE_BREAK: ProtocolError = { status: STATUS_CODE.BAD_REQUEST, message: HTTP_MESSAGES.strayLineBreak };

const HEAD_TOO_LARGE: ProtocolError = {
    status: STATUS_CODE.REQUEST_HEADER_FIELDS_TOO_LARGE,
    message: HTTP_MESSAGES.headTooLarge(MAX_HEAD_BYTES),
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

    const headText = buffer.subarray(0, headEnd).toString(HEAD_ENCODING);
    if (STRAY_LINE_BREAK_PATTERN.test(headText)) {
        return invalid(STRAY_LINE_BREAK);
    }

    const head = parseHead(headText);
    return head.ok ? completePart(head.value, headSize) : invalid(head.error);
}

// Sem esse limite, quem nunca envia a linha vazia faria o buffer da conexão crescer até esgotar a memória.
function classifyUnfinishedHead<Head>(buffer: Buffer): PartResult<Head> {
    return buffer.length >= MAX_HEAD_BYTES ? invalid(HEAD_TOO_LARGE) : INCOMPLETE;
}
