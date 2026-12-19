import type { Attempt, BackendResponseHead, ExchangeError, ForwardedRequest, InjectedChaos, Locale, ResponseOrigin } from "@frevo/events";
import type net from "node:net";
import type { Readable } from "node:stream";
import { CONNECTION_OPTION, CRLF, HEAD_TERMINATOR, HEADER, HTTP_VERSION, LF, SERIALIZED_FIELD_SEPARATOR } from "./constants.js";
import type { FieldValue } from "./fields.js";
import { HTTP_MESSAGES } from "./messages.js";
import { reasonPhraseOf, STATUS_CODE } from "./status.js";

const TEXT_PLAIN_UTF8 = "text/plain; charset=utf-8";
// Enquadramento e persistência são sempre definidos pelo servidor: um valor errado vindo da aplicação
// dessincronizaria a conexão.
const SERVER_DEFINED_FIELDS: ReadonlySet<string> = new Set([HEADER.CONTENT_LENGTH, HEADER.TRANSFER_ENCODING, HEADER.CONNECTION]);
const NO_DEFAULT_HEADERS: [string, FieldValue][] = [];
const NO_SERVER_HEADERS: ReadonlyMap<string, FieldValue> = new Map();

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

// O que o handler conta, para o registro do tráfego, sobre como produziu a resposta: quem a deu e, no proxy, as
// tentativas, a requisição enviada ao backend, os tempos da última tentativa, a cabeça que o backend respondeu, o erro
// e o que o chaos provocou. Não vai para o cliente.
export interface ResponseReport {
    origin: ResponseOrigin;
    error?: ExchangeError;
    backend?: string;
    attempts?: readonly Attempt[];
    forwarded?: ForwardedRequest;
    connectMs?: number;
    sentMs?: number;
    fromBackend?: BackendResponseHead;
    chaos?: InjectedChaos;
}

// O que vai na cabeça de toda resposta. O status é um número qualquer, e não só os que o frevo conhece: a resposta
// pode vir de um backend.
interface ResponseStart {
    status: number;
    reason?: string;
    headers?: ReadonlyMap<string, FieldValue>;
    report?: ResponseReport;
}

export interface HttpResponse extends ResponseStart {
    body: ResponseBody;
}

// RFC 9110 §15.2: uma resposta provisória (103 Early Hints, por exemplo) só tem cabeça, e a resposta final ainda vem.
export type InterimResponse = Pick<ResponseStart, "status" | "reason" | "headers">;

// A resposta a um erro inesperado no handler, sem detalhes: eles vão para o log, e não para o cliente.
export function buildInternalErrorResponse(locale: Locale): HttpResponse {
    return { status: STATUS_CODE.INTERNAL_SERVER_ERROR, body: HTTP_MESSAGES.internalError[locale] + LF };
}

// RFC 9110 §7.8 e §15.2.2: o 101 Switching Protocols é a última resposta HTTP da conexão. Depois da linha vazia, ela
// passa a falar o protocolo anunciado (um WebSocket, por exemplo), e quem a assume não é mais a camada HTTP.
export interface ProtocolSwitch {
    reason?: string;
    headers?: ReadonlyMap<string, FieldValue>;
    // O protocolo que a conexão passa a falar, anunciado no Upgrade do 101.
    protocol: string;
    // Recebe a conexão logo depois da cabeça do 101, com os bytes que o cliente já tinha enviado depois da requisição.
    takeOver: (socket: net.Socket, received: Buffer) => void;
    // Libera o que a troca segura (a conexão com um backend) se a conexão nunca for assumida: o cliente foi embora.
    discard?: () => void;
    report?: ResponseReport;
}

// O que um handler pode devolver: uma resposta, ou a troca de protocolo da conexão.
export type HandlerResponse = HttpResponse | ProtocolSwitch;

export interface HeadOptions {
    keepAlive: boolean;
    framingFields: ReadonlyMap<string, string>;
}

// Os campos da cabeça além dos da aplicação: os padrões, que a aplicação pode substituir, e os do servidor, que não.
interface HeadFields {
    defaults: [string, FieldValue][];
    server: ReadonlyMap<string, FieldValue>;
}

export function serializeHead(response: HttpResponse, options: HeadOptions): string {
    return serializeResponseStart(response, listHeadFields(response, options));
}

// Os campos na ordem em que saem: os da aplicação, e os do servidor por último.
export function listHeadFields(response: HttpResponse, options: HeadOptions): Map<string, FieldValue> {
    // Explícito até no HTTP/1.1, onde keep-alive é o padrão: um cliente HTTP/1.0 só mantém a conexão se ler "keep-alive".
    const connection = options.keepAlive ? CONNECTION_OPTION.KEEP_ALIVE : CONNECTION_OPTION.CLOSE;
    const server = new Map([...options.framingFields, [HEADER.CONNECTION, connection]]);
    return buildHeaders(response, { defaults: defaultHeaders(response.body), server });
}

export function serializeSwitchHead(response: ProtocolSwitch): string {
    return serializeResponseStart({ ...response, status: STATUS_CODE.SWITCHING_PROTOCOLS }, listSwitchHeadFields(response));
}

// RFC 9110 §7.6.1: o Upgrade vale só para esta conexão, e o "upgrade" no Connection diz isso a quem estiver no meio.
export function listSwitchHeadFields(response: ProtocolSwitch): Map<string, FieldValue> {
    const server = new Map([
        [HEADER.CONNECTION, CONNECTION_OPTION.UPGRADE],
        [HEADER.UPGRADE, response.protocol],
    ]);
    return buildHeaders(response, { defaults: NO_DEFAULT_HEADERS, server });
}

export function serializeInterimResponse(response: InterimResponse): string {
    return serializeResponseStart(response, buildHeaders(response, { defaults: NO_DEFAULT_HEADERS, server: NO_SERVER_HEADERS }));
}

export function isProtocolSwitch(response: HandlerResponse): response is ProtocolSwitch {
    return "takeOver" in response;
}

export function isInMemoryBody(body: ResponseBody): body is InMemoryBody {
    return typeof body === "string" || Buffer.isBuffer(body);
}

export function hasKnownLength(body: StreamedBody | OpenEndedBody): body is StreamedBody {
    return "length" in body;
}

// A resposta que não vai ser enviada (o cliente foi embora enquanto o handler trabalhava) libera o que segura.
export function discardResponse(response: HandlerResponse): void {
    if (isProtocolSwitch(response)) {
        return response.discard?.();
    }
    discardBody(response.body);
}

export function discardBody(body: ResponseBody): void {
    if (isInMemoryBody(body)) {
        return;
    }
    body.discard?.();
}

function serializeResponseStart(start: ResponseStart, headers: ReadonlyMap<string, FieldValue>): string {
    const statusLine = `${HTTP_VERSION.V1_1} ${start.status} ${start.reason ?? reasonPhraseOf(start.status)}`;
    const headerLines = [...headers].flatMap(([name, value]) => serializeFieldLines(name, value));

    return [statusLine, ...headerLines].join(CRLF) + HEAD_TERMINATOR;
}

// Os campos do servidor vêm por último e prevalecem; os da aplicação com o mesmo nome são descartados.
function buildHeaders(start: Pick<ResponseStart, "headers">, fields: HeadFields): Map<string, FieldValue> {
    const applicationHeaders = [...(start.headers ?? [])].filter(([name]) => isApplicationHeader(name));
    return new Map([...fields.defaults, ...applicationHeaders, ...fields.server]);
}

// Texto sem tipo declarado é anunciado como texto. Bytes sem tipo seguem sem Content-Type, como chegaram
// (de um backend, por exemplo): adivinhar o tipo cabe a quem recebe (RFC 9110 §8.3).
function defaultHeaders(body: ResponseBody): [string, FieldValue][] {
    return typeof body === "string" ? [[HEADER.CONTENT_TYPE, TEXT_PLAIN_UTF8]] : NO_DEFAULT_HEADERS;
}

function isApplicationHeader(name: string): boolean {
    return !SERVER_DEFINED_FIELDS.has(name);
}

// Um campo com vários valores sai numa linha por valor, na ordem em que foram dados.
function serializeFieldLines(name: string, value: FieldValue): string[] {
    return [value].flat().map((singleValue) => name + SERIALIZED_FIELD_SEPARATOR + singleValue);
}
