import type { Readable } from "node:stream";
import { CONNECTION_OPTION, CRLF, HEAD_TERMINATOR, HEADER, HTTP_VERSION, SERIALIZED_FIELD_SEPARATOR } from "./constants.js";
import type { FieldValue } from "./fields.js";
import { reasonPhraseOf } from "./status.js";

const TEXT_PLAIN_UTF8 = "text/plain; charset=utf-8";
// Enquadramento e persistência são sempre definidos pelo servidor: um valor errado vindo da aplicação
// dessincronizaria a conexão.
const SERVER_DEFINED_FIELDS: ReadonlySet<string> = new Set([HEADER.CONTENT_LENGTH, HEADER.TRANSFER_ENCODING, HEADER.CONNECTION]);

// Um corpo lido de uma fonte (um arquivo, a conexão com um backend) só quando chega a hora de enviá-lo.
interface BodySource {
    open: () => Readable;
    // Libera a fonte de um corpo que não vai ser lido até o fim (a resposta a HEAD, o cliente que foi embora), como
    // a conexão com o backend. Não muda nada depois que o corpo foi lido. Quem só abre a fonte no open não precisa.
    discard?: () => void;
}

// Corpo grande demais para a memória: o tamanho é conhecido de antemão (Content-Length).
export interface StreamedBody extends BodySource {
    length: number;
}

// Corpo produzido aos poucos, sem tamanho conhecido quando a resposta começa (ex.: eventos enviados conforme acontecem).
export type OpenEndedBody = BodySource;

export type InMemoryBody = string | Buffer;
export type ResponseBody = InMemoryBody | StreamedBody | OpenEndedBody;

// O status é um número qualquer, e não só os que o frevo conhece: a resposta pode vir de um backend.
export interface HttpResponse {
    status: number;
    reason?: string;
    body: ResponseBody;
    headers?: ReadonlyMap<string, FieldValue>;
}

export interface HeadOptions {
    keepAlive: boolean;
    framingFields: ReadonlyMap<string, string>;
}

export function serializeHead(response: HttpResponse, options: HeadOptions): string {
    const statusLine = `${HTTP_VERSION.V1_1} ${response.status} ${response.reason ?? reasonPhraseOf(response.status)}`;
    const headerLines = [...buildHeaders(response, options)].flatMap(([name, value]) => serializeFieldLines(name, value));

    return [statusLine, ...headerLines].join(CRLF) + HEAD_TERMINATOR;
}

export function isInMemoryBody(body: ResponseBody): body is InMemoryBody {
    return typeof body === "string" || Buffer.isBuffer(body);
}

export function hasKnownLength(body: StreamedBody | OpenEndedBody): body is StreamedBody {
    return "length" in body;
}

export function discardBody(body: ResponseBody): void {
    if (isInMemoryBody(body)) {
        return;
    }
    body.discard?.();
}

// Os campos de enquadramento são sempre os do servidor: os da aplicação com o mesmo nome são descartados.
function buildHeaders(response: HttpResponse, options: HeadOptions): Map<string, FieldValue> {
    const applicationHeaders = [...(response.headers ?? [])].filter(([name]) => isApplicationHeader(name));
    const headers = new Map([...defaultHeaders(response.body), ...applicationHeaders, ...options.framingFields]);
    // Explícito até no HTTP/1.1, onde keep-alive é o padrão: um cliente HTTP/1.0 só mantém a conexão se ler "keep-alive".
    headers.set(HEADER.CONNECTION, options.keepAlive ? CONNECTION_OPTION.KEEP_ALIVE : CONNECTION_OPTION.CLOSE);

    return headers;
}

// Texto sem tipo declarado é anunciado como texto. Bytes sem tipo seguem sem Content-Type, como chegaram
// (de um backend, por exemplo): adivinhar o tipo cabe a quem recebe (RFC 9110 §8.3).
function defaultHeaders(body: ResponseBody): [string, FieldValue][] {
    return typeof body === "string" ? [[HEADER.CONTENT_TYPE, TEXT_PLAIN_UTF8]] : [];
}

function isApplicationHeader(name: string): boolean {
    return !SERVER_DEFINED_FIELDS.has(name);
}

// Um campo com vários valores sai numa linha por valor, na ordem em que foram dados.
function serializeFieldLines(name: string, value: FieldValue): string[] {
    return [value].flat().map((singleValue) => name + SERIALIZED_FIELD_SEPARATOR + singleValue);
}
