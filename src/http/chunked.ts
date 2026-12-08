import { succeed, type Result } from "../shared/result.js";
import { CRLF, HEAD_TERMINATOR, NOT_FOUND_INDEX } from "./constants.js";
import { describeBodyTooLarge, MAX_BODY_BYTES } from "./limits.js";
import {
    completePart,
    failWith,
    INCOMPLETE,
    invalid,
    isComplete,
    PARSE_STATUS,
    type IncompleteResult,
    type InvalidResult,
    type PartResult,
    type ProtocolError,
} from "./parse-result.js";
import { decodeForMessage } from "./received-text.js";
import { STATUS_CODE } from "./status.js";

const CRLF_BYTES = Buffer.from(CRLF);
const TRAILER_SECTION_END_BYTES = Buffer.from(HEAD_TERMINATOR);
const SIZE_LINE_ENCODING = "latin1";
// RFC 9112 §7.1: chunk-size [ chunk-ext ]; o espaço só é permitido antes do ";" de uma extensão (BWS).
const SIZE_LINE_PATTERN = /^(?<size>[0-9A-Fa-f]+)(?:[ \t]*;.*)?$/;
const HEXADECIMAL_RADIX = 16;
const LAST_CHUNK_SIZE = 0;
const EMPTY_BUFFER = Buffer.alloc(0);

// RFC 9112 §7.1: o último chunk, de tamanho 0, seguido da seção de trailers vazia.
export const LAST_CHUNK = LAST_CHUNK_SIZE + CRLF + CRLF;

const MISSING_DATA_TERMINATOR: ProtocolError = {
    status: STATUS_CODE.BAD_REQUEST,
    message: "Os dados do chunk não terminam com CRLF no tamanho anunciado",
};

// Um pedaço vazio não vira chunk: com tamanho 0, ele seria lido como o último e encerraria o corpo antes da hora.
export function encodeChunk(data: Buffer): Buffer {
    if (data.length === LAST_CHUNK_SIZE) {
        return EMPTY_BUFFER;
    }

    const sizeLine = Buffer.from(data.length.toString(HEXADECIMAL_RADIX) + CRLF);
    return Buffer.concat([sizeLine, data, CRLF_BYTES]);
}

// "received" começa logo depois da cabeça. O tamanho devolvido é o do corpo codificado, como chegou pela
// conexão: é ele que separa esta mensagem da próxima (pipelining). O limite muda entre requisição e resposta.
export function decodeChunkedBody(received: Buffer, maxBodyBytes = MAX_BODY_BYTES): PartResult<Buffer> {
    return new ChunkedBodyDecoder(received, maxBodyBytes).decode();
}

// Lê os chunks em sequência, guardando os dados e avançando o offset. É descartado a cada chamada: se o corpo
// ainda não chegou inteiro, a próxima tentativa recomeça do início com mais bytes no buffer.
class ChunkedBodyDecoder {
    private readonly chunks: Buffer[] = [];
    private offset = 0;

    constructor(
        private readonly received: Buffer,
        private readonly maxBodyBytes: number,
    ) {}

    decode(): PartResult<Buffer> {
        let chunk = this.readNextChunk();
        while (isDataChunk(chunk)) {
            chunk = this.readNextChunk();
        }

        return isComplete(chunk) ? completePart(Buffer.concat(this.chunks), this.offset) : this.classifyUnfinishedBody(chunk);
    }

    // Lê o chunk que começa no offset e avança sobre ele. O valor é o tamanho dos dados: 0 marca o último chunk.
    private readNextChunk(): PartResult<number> {
        const sizeLine = this.readSizeLine();
        if (!isComplete(sizeLine)) {
            return sizeLine;
        }
        // Sem Content-Length, o tamanho total só é descoberto durante a leitura: cada chunk é conferido ao ser anunciado.
        if (this.exceedsBodyLimit(sizeLine.size + sizeLine.value)) {
            return this.rejectAsTooLarge();
        }

        this.offset += sizeLine.size;
        return sizeLine.value === LAST_CHUNK_SIZE ? this.readTrailerSection() : this.readChunkData(sizeLine.value);
    }

    private readSizeLine(): PartResult<number> {
        const lineEnd = this.received.indexOf(CRLF_BYTES, this.offset);
        if (lineEnd === NOT_FOUND_INDEX) {
            return INCOMPLETE;
        }

        const line = this.received.subarray(this.offset, lineEnd).toString(SIZE_LINE_ENCODING);
        const size = parseChunkSize(line);
        return size.ok ? completePart(size.value, lineEnd + CRLF_BYTES.length - this.offset) : invalid(size.error);
    }

    private readChunkData(size: number): PartResult<number> {
        const dataEnd = this.offset + size;
        if (this.received.length < dataEnd + CRLF_BYTES.length) {
            return INCOMPLETE;
        }
        // Sem o CRLF logo depois dos dados, o tamanho anunciado não confere com o que chegou: o enquadramento se perdeu.
        if (!this.hasCrlfAt(dataEnd)) {
            return invalid(MISSING_DATA_TERMINATOR);
        }

        this.chunks.push(this.received.subarray(this.offset, dataEnd));
        this.offset = dataEnd + CRLF_BYTES.length;
        return completePart(size, size + CRLF_BYTES.length);
    }

    // RFC 9112 §7.1.2: os trailers podem ser descartados, então só importa achar a linha vazia que fecha a seção.
    // A busca começa no CRLF do último chunk, para que a seção sem trailers (só a linha vazia) também forme CRLF CRLF.
    private readTrailerSection(): PartResult<number> {
        const searchStart = this.offset - CRLF_BYTES.length;
        const sectionEnd = this.received.indexOf(TRAILER_SECTION_END_BYTES, searchStart);
        if (sectionEnd === NOT_FOUND_INDEX) {
            return INCOMPLETE;
        }

        const sectionSize = sectionEnd + TRAILER_SECTION_END_BYTES.length - this.offset;
        if (this.exceedsBodyLimit(sectionSize)) {
            return this.rejectAsTooLarge();
        }

        this.offset += sectionSize;
        return completePart(LAST_CHUNK_SIZE, sectionSize);
    }

    // Enquanto o corpo não termina, todo byte recebido pertence a ele: passado o limite, não adianta esperar o resto.
    // É o que barra uma linha de tamanho ou uma seção de trailers que nunca terminam.
    private classifyUnfinishedBody(result: IncompleteResult | InvalidResult): PartResult<Buffer> {
        const isOverLimit = result.kind === PARSE_STATUS.INCOMPLETE && this.received.length > this.maxBodyBytes;
        return isOverLimit ? this.rejectAsTooLarge() : result;
    }

    private exceedsBodyLimit(nextPartSize: number): boolean {
        return this.offset + nextPartSize > this.maxBodyBytes;
    }

    private rejectAsTooLarge(): InvalidResult {
        return invalid(describeBodyTooLarge(this.maxBodyBytes));
    }

    private hasCrlfAt(position: number): boolean {
        return this.received.subarray(position, position + CRLF_BYTES.length).equals(CRLF_BYTES);
    }
}

function isDataChunk(chunk: PartResult<number>): boolean {
    return isComplete(chunk) && chunk.value !== LAST_CHUNK_SIZE;
}

// RFC 9112 §7.1.1: extensões desconhecidas devem ser ignoradas; este servidor não reconhece nenhuma.
function parseChunkSize(line: string): Result<number, ProtocolError> {
    const sizeText = SIZE_LINE_PATTERN.exec(line)?.groups?.size;
    if (sizeText === undefined) {
        return failWith(STATUS_CODE.BAD_REQUEST, `Linha de tamanho de chunk inválida: "${decodeForMessage(line)}"`);
    }

    return succeed(Number.parseInt(sizeText, HEXADECIMAL_RADIX));
}
