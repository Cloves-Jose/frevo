import type { Readable } from "node:stream";
import { CONNECTION_OPTION, CRLF, FIELD_NAME_TERMINATOR, HEAD_TERMINATOR, HEADER, HTTP_VERSION } from "./constants.js";
import { REASON_PHRASES, type StatusCode } from "./status.js";

const TEXT_PLAIN_UTF8 = "text/plain; charset=utf-8";
// O espaço depois dos dois-pontos é opcional para quem lê (OWS), mas é a forma que todo cliente espera ver.
const SERIALIZED_FIELD_SEPARATOR = FIELD_NAME_TERMINATOR + " ";
// Descrevem o enquadramento da mensagem: um valor errado vindo da aplicação dessincronizaria a conexão.
const FRAMING_HEADERS: ReadonlySet<string> = new Set([HEADER.CONTENT_LENGTH, HEADER.TRANSFER_ENCODING, HEADER.CONNECTION]);

// Corpo grande demais para a memória: o tamanho é conhecido de antemão (Content-Length), e os bytes
// só são lidos quando chega a hora de enviá-los.
export interface StreamedBody {
    length: number;
    open: () => Readable;
}

// Corpo produzido aos poucos, sem tamanho conhecido quando a resposta começa (ex.: eventos enviados conforme acontecem).
export interface OpenEndedBody {
    open: () => Readable;
}

export type InMemoryBody = string | Buffer;
export type ResponseBody = InMemoryBody | StreamedBody | OpenEndedBody;

export interface HttpResponse {
    status: StatusCode;
    body: ResponseBody;
    headers?: ReadonlyMap<string, string>;
}

export interface HeadOptions {
    keepAlive: boolean;
    framingFields: ReadonlyMap<string, string>;
}

export function serializeHead(response: HttpResponse, options: HeadOptions): string {
    const statusLine = `${HTTP_VERSION.V1_1} ${response.status} ${REASON_PHRASES[response.status]}`;
    const headerLines = [...buildHeaders(response, options)].map(([name, value]) => name + SERIALIZED_FIELD_SEPARATOR + value);

    return [statusLine, ...headerLines].join(CRLF) + HEAD_TERMINATOR;
}

export function isInMemoryBody(body: ResponseBody): body is InMemoryBody {
    return typeof body === "string" || Buffer.isBuffer(body);
}

export function hasKnownLength(body: StreamedBody | OpenEndedBody): body is StreamedBody {
    return "length" in body;
}

// Os campos de enquadramento são sempre os do servidor: os da aplicação com o mesmo nome são descartados.
function buildHeaders(response: HttpResponse, options: HeadOptions): Map<string, string> {
    const applicationHeaders = [...(response.headers ?? [])].filter(([name]) => isApplicationHeader(name));
    const headers = new Map([[HEADER.CONTENT_TYPE, TEXT_PLAIN_UTF8], ...applicationHeaders, ...options.framingFields]);
    // Explícito até no HTTP/1.1, onde keep-alive é o padrão: um cliente HTTP/1.0 só mantém a conexão se ler "keep-alive".
    headers.set(HEADER.CONNECTION, options.keepAlive ? CONNECTION_OPTION.KEEP_ALIVE : CONNECTION_OPTION.CLOSE);

    return headers;
}

function isApplicationHeader(name: string): boolean {
    return !FRAMING_HEADERS.has(name);
}
