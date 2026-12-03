import type { Readable } from "node:stream";
import { CONNECTION_OPTION, CRLF, FIELD_NAME_TERMINATOR, HEAD_TERMINATOR, HEADER, HTTP_VERSION } from "./constants.js";
import { REASON_PHRASES, type StatusCode } from "./status.js";

const TEXT_PLAIN_UTF8 = "text/plain; charset=utf-8";
// O espaço depois dos dois-pontos é opcional para quem lê (OWS), mas é a forma que todo cliente espera ver.
const SERIALIZED_FIELD_SEPARATOR = FIELD_NAME_TERMINATOR + " ";

// Corpo grande demais para a memória: o tamanho é conhecido de antemão (Content-Length), e os bytes
// só são lidos quando chega a hora de enviá-los.
export interface StreamedBody {
    length: number;
    open: () => Readable;
}

export type InMemoryBody = string | Buffer;
export type ResponseBody = InMemoryBody | StreamedBody;

export interface HttpResponse {
    status: StatusCode;
    body: ResponseBody;
    headers?: ReadonlyMap<string, string>;
}

export interface HeadOptions {
    keepAlive: boolean;
}

export function serializeHead(response: HttpResponse, options: HeadOptions): string {
    const statusLine = `${HTTP_VERSION.V1_1} ${response.status} ${REASON_PHRASES[response.status]}`;
    const headerLines = [...buildHeaders(response, options)].map(([name, value]) => name + SERIALIZED_FIELD_SEPARATOR + value);

    return [statusLine, ...headerLines].join(CRLF) + HEAD_TERMINATOR;
}

export function isInMemoryBody(body: ResponseBody): body is InMemoryBody {
    return typeof body === "string" || Buffer.isBuffer(body);
}

// Content-Length e Connection descrevem o enquadramento da mensagem, então são sempre calculados aqui e
// sobrescrevem os da aplicação: um valor errado vindo de fora dessincronizaria a conexão.
function buildHeaders(response: HttpResponse, options: HeadOptions): Map<string, string> {
    const headers = new Map<string, string>([[HEADER.CONTENT_TYPE, TEXT_PLAIN_UTF8], ...(response.headers ?? [])]);
    // RFC 9110 §8.6: a resposta a HEAD informa o tamanho que o corpo teria, mesmo sem enviá-lo.
    headers.set(HEADER.CONTENT_LENGTH, String(countBodyBytes(response.body)));
    // Explícito até no HTTP/1.1, onde keep-alive é o padrão: um cliente HTTP/1.0 só mantém a conexão se ler "keep-alive".
    headers.set(HEADER.CONNECTION, options.keepAlive ? CONNECTION_OPTION.KEEP_ALIVE : CONNECTION_OPTION.CLOSE);

    return headers;
}

// Content-Length conta bytes: numa string, um caractere acentuado ocupa mais de um byte em UTF-8.
function countBodyBytes(body: ResponseBody): number {
    return typeof body === "string" ? Buffer.byteLength(body) : body.length;
}
