import { LocalizedError } from "../shared/localized-text.js";
import { encodeChunk, LAST_CHUNK } from "./chunked.js";
import { HEADER, HTTP_VERSION, TRANSFER_CODING } from "./constants.js";
import { HTTP_MESSAGES } from "./messages.js";
import type { HttpRequest } from "./request.js";
import {
    hasKnownLength,
    isInMemoryBody,
    type HttpResponse,
    type InMemoryBody,
    type OpenEndedBody,
    type StreamedBody,
} from "./response.js";
import { isBodilessStatus } from "./status.js";

const EMPTY_LENGTH = 0;
const NO_FRAMING_FIELDS: ReadonlyMap<string, string> = new Map();
// RFC 9110 §8.6: um 204 não pode ter Content-Length; num 304 ele descreveria outro corpo, o da resposta 200.
const BODILESS_FRAMING: BodyFraming = { fields: NO_FRAMING_FIELDS, closesConnection: false, writeBody: async () => undefined };

// Envia bytes respeitando o backpressure: é o ResponseWriter quem fornece, já ligado ao socket.
export type WriteData = (data: string | Buffer) => Promise<void>;

// Como o cliente vai saber onde o corpo termina: os campos que vão na cabeça e a forma de escrever os bytes.
export interface BodyFraming {
    fields: ReadonlyMap<string, string>;
    // Sem tamanho e sem chunked, o fim do corpo só é percebido quando a conexão fecha.
    closesConnection: boolean;
    writeBody: (write: WriteData) => Promise<void>;
}

export interface FramingOptions {
    acceptsChunked: boolean;
}

// RFC 9112 §6.1: Transfer-Encoding não existia no HTTP/1.0, então um cliente 1.0 não sabe desfazer o chunked.
export function acceptsChunkedResponse(request: HttpRequest): boolean {
    return request.version !== HTTP_VERSION.V1_0;
}

// RFC 9112 §6.3: as formas de delimitar o corpo. A escolha acontece só aqui; quem escreve usa o enquadramento recebido.
// Os campos são calculados mesmo quando o corpo não vai ser enviado: a resposta a HEAD descreve o corpo que o GET teria.
export function chooseBodyFraming(response: HttpResponse, options: FramingOptions): BodyFraming {
    const { status, body } = response;
    if (isBodilessStatus(status)) {
        return BODILESS_FRAMING;
    }
    if (isInMemoryBody(body)) {
        return frameInMemoryBody(body);
    }
    if (hasKnownLength(body)) {
        return frameStreamedBody(body);
    }

    return options.acceptsChunked ? frameChunkedBody(body) : frameCloseDelimitedBody(body);
}

// Content-Length conta bytes: numa string, um caractere acentuado ocupa mais de um byte em UTF-8.
function frameInMemoryBody(body: InMemoryBody): BodyFraming {
    const fields = contentLengthField(Buffer.byteLength(body));
    return { fields, closesConnection: false, writeBody: (write) => write(body) };
}

function frameStreamedBody(body: StreamedBody): BodyFraming {
    const fields = contentLengthField(body.length);
    return { fields, closesConnection: false, writeBody: (write) => writeStreamedBody(body, write) };
}

function frameChunkedBody(body: OpenEndedBody): BodyFraming {
    const fields = new Map([[HEADER.TRANSFER_ENCODING, TRANSFER_CODING.CHUNKED]]);
    return { fields, closesConnection: false, writeBody: (write) => writeChunkedBody(body, write) };
}

function frameCloseDelimitedBody(body: OpenEndedBody): BodyFraming {
    return { fields: NO_FRAMING_FIELDS, closesConnection: true, writeBody: (write) => writePieces(body, write) };
}

function contentLengthField(length: number): ReadonlyMap<string, string> {
    return new Map([[HEADER.CONTENT_LENGTH, String(length)]]);
}

// O arquivo é lido em pedaços, e cada pedaço só é pedido depois que o anterior coube no socket:
// a memória usada fica limitada ao tamanho de um pedaço, seja qual for o tamanho do arquivo.
async function writeStreamedBody(body: StreamedBody, write: WriteData): Promise<void> {
    if (body.length === EMPTY_LENGTH) {
        return;
    }

    let sentBytes = 0;
    for await (const piece of openPieces(body)) {
        await write(piece);
        sentBytes += piece.length;
    }
    // Se o arquivo encolheu depois de medido, o cliente ficaria esperando os bytes que faltam do Content-Length.
    if (sentBytes !== body.length) {
        throw new LocalizedError(HTTP_MESSAGES.bodySizeMismatch(sentBytes, body.length));
    }
}

// O último chunk é o que diz ao cliente que o corpo terminou. Se o stream falhar antes dele, a conexão
// é derrubada, e o cliente sabe que a resposta veio incompleta.
async function writeChunkedBody(body: OpenEndedBody, write: WriteData): Promise<void> {
    for await (const piece of openPieces(body)) {
        await write(encodeChunk(piece));
    }
    await write(LAST_CHUNK);
}

// Sem moldura nenhuma: se o stream falhar no meio, o cliente não tem como distinguir o corte do fim normal.
async function writePieces(body: OpenEndedBody, write: WriteData): Promise<void> {
    for await (const piece of openPieces(body)) {
        await write(piece);
    }
}

function openPieces(body: StreamedBody | OpenEndedBody): AsyncIterable<Buffer> {
    return body.open() as AsyncIterable<Buffer>;
}
