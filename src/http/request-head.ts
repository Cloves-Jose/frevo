import { combineResults, succeed, type Result } from "../shared/result.js";
import { CRLF, FIELD_NAME_TERMINATOR, HEAD_TERMINATOR, HEADER, HTTP_VERSION, METHOD, NOT_FOUND_INDEX } from "./constants.js";
import { MAX_HEAD_BYTES } from "./limits.js";
import {
    completePart,
    failWith,
    INCOMPLETE,
    invalid,
    type PartResult,
    type ProtocolError,
} from "./parse-result.js";
import { STATUS_CODE } from "./status.js";
import { parseTarget, type RequestTarget } from "./target.js";

// latin1 mapeia cada byte em exatamente um caractere, então a decodificação nunca falha.
const HEAD_ENCODING = "latin1";
const HEAD_TERMINATOR_BYTES = Buffer.from(HEAD_TERMINATOR);
const REQUEST_LINE_SEPARATOR = " ";
const REQUEST_LINE_PART_COUNT = 3;
const EMPTY_REQUEST_LINE_PART = "";
const HEADER_VALUE_JOINER = ", ";
const MAX_HOST_FIELDS = 1;
const TOKEN_PATTERN = /^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/;
const HTTP_VERSION_PATTERN = /^HTTP\/(?<major>\d)\.\d$/;
const SUPPORTED_MAJOR_VERSION = "1";
const SUPPORTED_METHODS: ReadonlySet<string> = new Set([METHOD.GET, METHOD.HEAD, METHOD.POST]);

interface RequestLine {
    method: string;
    target: string;
    version: string;
}

export interface RequestHead extends RequestLine, RequestTarget {
    headers: Map<string, string>;
}

interface HeaderField {
    name: string;
    value: string;
}

const HEAD_TOO_LARGE: ProtocolError = {
    status: STATUS_CODE.REQUEST_HEADER_FIELDS_TOO_LARGE,
    message: `A cabeça da requisição excede o limite de ${MAX_HEAD_BYTES} bytes`,
};

export function readHead(buffer: Buffer): PartResult<RequestHead> {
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

// Sem esse limite, um cliente que nunca envia a linha vazia faria o buffer da conexão crescer até esgotar a memória.
function classifyUnfinishedHead(buffer: Buffer): PartResult<RequestHead> {
    return buffer.length >= MAX_HEAD_BYTES ? invalid(HEAD_TOO_LARGE) : INCOMPLETE;
}

function parseHead(headText: string): Result<RequestHead, ProtocolError> {
    const [requestLineText = "", ...headerLines] = headText.split(CRLF);

    const requestLine = parseRequestLine(requestLineText);
    if (!requestLine.ok) {
        return requestLine;
    }

    const target = parseTarget(requestLine.value.target);
    if (!target.ok) {
        return failWith(STATUS_CODE.BAD_REQUEST, target.error);
    }

    const headers = parseHeaders(headerLines);
    if (!headers.ok) {
        return headers;
    }

    return requireHost({ ...requestLine.value, ...target.value, headers: headers.value });
}

function parseRequestLine(line: string): Result<RequestLine, ProtocolError> {
    const parts = line.split(REQUEST_LINE_SEPARATOR);
    if (!isWellFormedRequestLine(parts)) {
        return failWith(STATUS_CODE.BAD_REQUEST, `Request line malformatada: "${line}"`);
    }

    const [method, target, version] = parts;
    return validateRequestLine({ method, target, version });
}

// Um espaço duplo, ou nas pontas, gera uma parte vazia na divisão.
function isWellFormedRequestLine(parts: string[]): parts is [string, string, string] {
    return parts.length === REQUEST_LINE_PART_COUNT && !parts.includes(EMPTY_REQUEST_LINE_PART);
}

function validateRequestLine(requestLine: RequestLine): Result<RequestLine, ProtocolError> {
    const { method, version } = requestLine;
    if (!TOKEN_PATTERN.test(method)) {
        return failWith(STATUS_CODE.BAD_REQUEST, `Método inválido: "${method}"`);
    }

    const majorVersion = HTTP_VERSION_PATTERN.exec(version)?.groups?.major;
    if (majorVersion === undefined) {
        return failWith(STATUS_CODE.BAD_REQUEST, `Versão HTTP inválida: "${version}"`);
    }
    // RFC 9110 §2.5: só a versão maior muda a sintaxe da mensagem, então HTTP/1.0 e HTTP/1.1 usam o mesmo parser.
    if (majorVersion !== SUPPORTED_MAJOR_VERSION) {
        return failWith(STATUS_CODE.HTTP_VERSION_NOT_SUPPORTED, `Versão HTTP não suportada: "${version}"`);
    }
    if (!SUPPORTED_METHODS.has(method)) {
        return failWith(STATUS_CODE.NOT_IMPLEMENTED, `Método não implementado: "${method}"`);
    }

    return succeed(requestLine);
}

function parseHeaders(lines: string[]): Result<Map<string, string>, ProtocolError> {
    const fields = combineResults(lines.map(parseHeaderLine));
    if (!fields.ok) {
        return fields;
    }
    // RFC 9112 §3.2: dois Host tornam ambíguo a qual site a requisição se destina.
    if (hasRepeatedHost(fields.value)) {
        return failWith(STATUS_CODE.BAD_REQUEST, "Cabeçalho Host repetido");
    }

    return succeed(combineFields(fields.value));
}

function parseHeaderLine(line: string): Result<HeaderField, ProtocolError> {
    const separatorIndex = line.indexOf(FIELD_NAME_TERMINATOR);
    if (separatorIndex === NOT_FOUND_INDEX) {
        return failWith(STATUS_CODE.BAD_REQUEST, `Cabeçalho sem "${FIELD_NAME_TERMINATOR}": "${line}"`);
    }

    const name = line.slice(0, separatorIndex);
    // RFC 9112 §5.1: espaço entre o nome e ":" deve ser rejeitado, pois abre brecha para request smuggling.
    if (!TOKEN_PATTERN.test(name)) {
        return failWith(STATUS_CODE.BAD_REQUEST, `Nome de cabeçalho inválido: "${name}"`);
    }

    const value = line.slice(separatorIndex + FIELD_NAME_TERMINATOR.length).trim();
    return succeed({ name: name.toLowerCase(), value });
}

function hasRepeatedHost(fields: HeaderField[]): boolean {
    return fields.filter((field) => field.name === HEADER.HOST).length > MAX_HOST_FIELDS;
}

function combineFields(fields: HeaderField[]): Map<string, string> {
    const headers = new Map<string, string>();
    for (const field of fields) {
        addHeader(headers, field);
    }

    return headers;
}

// RFC 9110 §5.3: um campo repetido equivale a uma única lista de valores separados por vírgula.
function addHeader(headers: Map<string, string>, field: HeaderField): void {
    const existingValue = headers.get(field.name);
    const combinedValue = existingValue === undefined ? field.value : existingValue + HEADER_VALUE_JOINER + field.value;

    headers.set(field.name, combinedValue);
}

function requireHost(head: RequestHead): Result<RequestHead, ProtocolError> {
    if (isMissingRequiredHost(head)) {
        return failWith(STATUS_CODE.BAD_REQUEST, "Cabeçalho Host ausente, obrigatório a partir do HTTP/1.1");
    }

    return succeed(head);
}

// RFC 9112 §3.2: o Host é obrigatório a partir do HTTP/1.1; é ele que permite vários sites no mesmo endereço IP.
function isMissingRequiredHost(head: RequestHead): boolean {
    return head.version !== HTTP_VERSION.V1_0 && !head.headers.has(HEADER.HOST);
}
