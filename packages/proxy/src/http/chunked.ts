import { fail, succeed, type Result } from "../shared/result.js";
import { CRLF, HEAD_TERMINATOR, NOT_FOUND_INDEX } from "./constants.js";
import { describeBodyTooLarge, MAX_HEAD_BYTES } from "./limits.js";
import type { BodyDecoder, BodyReader, DecodedPiece } from "./message-body.js";
import { HTTP_MESSAGES } from "./messages.js";
import {
    completePart,
    failWith,
    INCOMPLETE,
    invalid,
    isComplete,
    PARSE_STATUS,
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
// A linha de tamanho e a seção de trailers são as únicas partes do corpo guardadas até terminarem. Os trailers
// são campos, como os da cabeça, e recebem o mesmo limite; sem ele, uma linha que nunca termina faria o buffer
// crescer sem fim, mesmo num corpo sem limite de tamanho.
const MAX_FRAMING_BYTES = MAX_HEAD_BYTES;

// RFC 9112 §7.1: o último chunk, de tamanho 0, seguido da seção de trailers vazia.
export const LAST_CHUNK = LAST_CHUNK_SIZE + CRLF + CRLF;

// O corpo que passa adiante conforme chega não se acumula na memória, e por isso não precisa de limite.
export const NO_BODY_LIMIT = Number.POSITIVE_INFINITY;

const MISSING_DATA_TERMINATOR: ProtocolError = {
    status: STATUS_CODE.BAD_REQUEST,
    message: HTTP_MESSAGES.missingChunkTerminator,
};

const FRAMING_TOO_LONG: ProtocolError = {
    status: STATUS_CODE.BAD_REQUEST,
    message: HTTP_MESSAGES.chunkFramingTooLong(MAX_FRAMING_BYTES),
};

// Um passo da leitura: completo, com os dados que trouxe (vazio para a moldura), à espera de bytes ou inválido.
type DecodeStep = PartResult<Buffer>;

// Um pedaço vazio não vira chunk: com tamanho 0, ele seria lido como o último e encerraria o corpo antes da hora.
export function encodeChunk(data: Buffer): Buffer {
    if (data.length === LAST_CHUNK_SIZE) {
        return EMPTY_BUFFER;
    }

    const sizeLine = Buffer.from(data.length.toString(HEXADECIMAL_RADIX) + CRLF);
    return Buffer.concat([sizeLine, data, CRLF_BYTES]);
}

// "received" traz sempre tudo o que chegou depois da cabeça, mas só a parte nova é decodificada: recomeçar a cada pacote
// custaria, num corpo de dezenas de MB, centenas de decodificações do corpo inteiro. O tamanho devolvido é o do corpo
// codificado, como chegou pela conexão: é ele que separa esta mensagem da próxima (pipelining).
export function createChunkedReader(maxBodyBytes: number): BodyReader {
    const decoder = new ChunkedDecoder(maxBodyBytes);
    const pieces: Buffer[] = [];
    let decodedBytes = 0;

    return (received) => {
        const piece = decoder.decode(received.subarray(decodedBytes));
        decodedBytes = received.length;
        if (!piece.ok) {
            return invalid(piece.error);
        }

        pieces.push(piece.value.data);
        return piece.value.done ? completePart(Buffer.concat(pieces), decoder.consumedBytes) : INCOMPLETE;
    };
}

// Lê o corpo conforme os bytes chegam, sem esperar que ele termine: os dados de um chunk saem assim que chegam,
// mesmo antes do fim do chunk. Só a moldura (linha de tamanho, CRLF, trailers) espera estar inteira.
// Cada passo da leitura é um método, e cada passo escolhe o seguinte.
export class ChunkedDecoder implements BodyDecoder {
    readonly endsAtClose = false;
    private pending = EMPTY_BUFFER;
    private consumed = 0;
    private remainingData = 0;
    private finished = false;
    private readStep: () => DecodeStep = () => this.readSizeLine();

    // O limite conta os bytes como chegam pela conexão: a moldura também entra na conta, senão milhares de
    // chunks de 1 byte custariam várias vezes o limite em memória.
    constructor(private readonly maxBodyBytes: number) {}

    get consumedBytes(): number {
        return this.consumed;
    }

    get surplusBytes(): number {
        return this.finished ? this.pending.length : 0;
    }

    // Consome os bytes recebidos e devolve os dados que eles trazem. Depois do fim do corpo, os bytes que
    // sobram (a próxima mensagem) ficam fora dos dados e da contagem de consumidos.
    decode(received: Buffer): Result<DecodedPiece, ProtocolError> {
        this.pending = Buffer.concat([this.pending, received]);
        const data = this.readAvailableData();
        return data.ok ? succeed({ data: data.value, done: this.finished }) : data;
    }

    private readAvailableData(): Result<Buffer, ProtocolError> {
        const pieces: Buffer[] = [];
        let step = this.readStep();
        while (isComplete(step)) {
            pieces.push(step.value);
            step = this.readStep();
        }

        return step.kind === PARSE_STATUS.INVALID ? fail(step.error) : succeed(Buffer.concat(pieces));
    }

    private readSizeLine(): DecodeStep {
        const lineEnd = this.pending.indexOf(CRLF_BYTES);
        if (lineEnd === NOT_FOUND_INDEX) {
            return this.waitForFraming();
        }

        const size = parseChunkSize(this.pending.subarray(0, lineEnd).toString(SIZE_LINE_ENCODING));
        if (!size.ok) {
            return invalid(size.error);
        }

        return this.startChunk(lineEnd + CRLF_BYTES.length, size.value);
    }

    // Sem Content-Length, o tamanho total só é descoberto durante a leitura: cada chunk é conferido ao ser anunciado.
    private startChunk(lineSize: number, size: number): DecodeStep {
        if (this.exceedsBodyLimit(lineSize + size)) {
            return this.rejectAsTooLarge();
        }

        this.consume(lineSize);
        this.remainingData = size;
        this.readStep = size === LAST_CHUNK_SIZE ? () => this.readTrailerSection() : () => this.readChunkData();
        return completePart(EMPTY_BUFFER, lineSize);
    }

    private readChunkData(): DecodeStep {
        if (this.pending.length === 0) {
            return INCOMPLETE;
        }

        const data = this.pending.subarray(0, this.remainingData);
        this.consume(data.length);
        this.remainingData -= data.length;
        if (this.remainingData === 0) {
            this.readStep = () => this.readDataTerminator();
        }
        return completePart(data, data.length);
    }

    // Sem o CRLF logo depois dos dados, o tamanho anunciado não confere com o que chegou: o enquadramento se perdeu.
    private readDataTerminator(): DecodeStep {
        if (this.pending.length < CRLF_BYTES.length) {
            return INCOMPLETE;
        }
        if (!this.startsWithCrlf()) {
            return invalid(MISSING_DATA_TERMINATOR);
        }

        this.consume(CRLF_BYTES.length);
        this.readStep = () => this.readSizeLine();
        return completePart(EMPTY_BUFFER, CRLF_BYTES.length);
    }

    // RFC 9112 §7.1.2: os trailers podem ser descartados, então só importa achar a linha vazia que fecha a seção.
    private readTrailerSection(): DecodeStep {
        const section = this.measureTrailerSection();
        if (!isComplete(section)) {
            return this.waitForFraming();
        }
        if (this.exceedsBodyLimit(section.size)) {
            return this.rejectAsTooLarge();
        }

        this.consume(section.size);
        this.finished = true;
        this.readStep = () => INCOMPLETE;
        return completePart(EMPTY_BUFFER, section.size);
    }

    // Sem trailers, a seção é só a linha vazia; com eles, termina na primeira linha vazia depois dos campos.
    private measureTrailerSection(): PartResult<number> {
        if (this.startsWithCrlf()) {
            return completePart(CRLF_BYTES.length, CRLF_BYTES.length);
        }

        const sectionEnd = this.pending.indexOf(TRAILER_SECTION_END_BYTES);
        const sectionSize = sectionEnd + TRAILER_SECTION_END_BYTES.length;
        return sectionEnd === NOT_FOUND_INDEX ? INCOMPLETE : completePart(sectionSize, sectionSize);
    }

    private waitForFraming(): DecodeStep {
        return this.pending.length > MAX_FRAMING_BYTES ? invalid(FRAMING_TOO_LONG) : INCOMPLETE;
    }

    private consume(size: number): void {
        this.pending = this.pending.subarray(size);
        this.consumed += size;
    }

    private exceedsBodyLimit(nextPartSize: number): boolean {
        return this.consumed + nextPartSize > this.maxBodyBytes;
    }

    private rejectAsTooLarge(): DecodeStep {
        return invalid(describeBodyTooLarge(this.maxBodyBytes));
    }

    private startsWithCrlf(): boolean {
        return this.pending.subarray(0, CRLF_BYTES.length).equals(CRLF_BYTES);
    }
}

// RFC 9112 §7.1.1: extensões desconhecidas devem ser ignoradas; este servidor não reconhece nenhuma.
function parseChunkSize(line: string): Result<number, ProtocolError> {
    const sizeText = SIZE_LINE_PATTERN.exec(line)?.groups?.size;
    if (sizeText === undefined) {
        return failWith(STATUS_CODE.BAD_REQUEST, HTTP_MESSAGES.invalidChunkSize(decodeForMessage(line)));
    }

    return succeed(Number.parseInt(sizeText, HEXADECIMAL_RADIX));
}
