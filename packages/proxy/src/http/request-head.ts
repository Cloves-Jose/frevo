import { succeed, type Result } from "../shared/result.js";
import { CRLF, HEADER, HTTP_VERSION, SUPPORTED_METHODS } from "./constants.js";
import { combineFields, isToken, parseHeaderLines, type HeaderField } from "./fields.js";
import { readMessageHead } from "./message-head.js";
import { HTTP_MESSAGES } from "./messages.js";
import { failWith, type PartResult, type ProtocolError } from "./parse-result.js";
import { decodeForMessage } from "./received-text.js";
import { STATUS_CODE } from "./status.js";
import { parseTarget, type RequestTarget } from "./target.js";

const REQUEST_LINE_SEPARATOR = " ";
const REQUEST_LINE_PART_COUNT = 3;
const EMPTY_REQUEST_LINE_PART = "";
const MAX_HOST_FIELDS = 1;
const HTTP_VERSION_PATTERN = /^HTTP\/(?<major>\d)\.\d$/;
const SUPPORTED_MAJOR_VERSION = "1";
// Os métodos que um backend comum espera receber pelo proxy; CONNECT e TRACE continuam recusados com 501.
const ACCEPTED_METHODS: ReadonlySet<string> = new Set(SUPPORTED_METHODS);

interface RequestLine {
    method: string;
    target: string;
    version: string;
}

export interface RequestHead extends RequestLine, RequestTarget {
    headers: Map<string, string>;
}

export function readHead(buffer: Buffer): PartResult<RequestHead> {
    return readMessageHead(buffer, parseHead);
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
        return failWith(STATUS_CODE.BAD_REQUEST, HTTP_MESSAGES.malformedRequestLine(decodeForMessage(line)));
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
    if (!isToken(method)) {
        return failWith(STATUS_CODE.BAD_REQUEST, HTTP_MESSAGES.invalidMethod(decodeForMessage(method)));
    }

    const majorVersion = HTTP_VERSION_PATTERN.exec(version)?.groups?.major;
    if (majorVersion === undefined) {
        return failWith(STATUS_CODE.BAD_REQUEST, HTTP_MESSAGES.invalidVersion(decodeForMessage(version)));
    }
    // RFC 9110 §2.5: só a versão maior muda a sintaxe da mensagem, então HTTP/1.0 e HTTP/1.1 usam o mesmo parser.
    if (majorVersion !== SUPPORTED_MAJOR_VERSION) {
        return failWith(STATUS_CODE.HTTP_VERSION_NOT_SUPPORTED, HTTP_MESSAGES.unsupportedVersion(version));
    }
    if (!ACCEPTED_METHODS.has(method)) {
        return failWith(STATUS_CODE.NOT_IMPLEMENTED, HTTP_MESSAGES.unsupportedMethod(method));
    }

    return succeed(requestLine);
}

function parseHeaders(lines: string[]): Result<Map<string, string>, ProtocolError> {
    const fields = parseHeaderLines(lines);
    if (!fields.ok) {
        return fields;
    }
    // RFC 9112 §3.2: dois Host tornam ambíguo a qual site a requisição se destina.
    if (hasRepeatedHost(fields.value)) {
        return failWith(STATUS_CODE.BAD_REQUEST, HTTP_MESSAGES.repeatedHost);
    }

    return succeed(combineFields(fields.value));
}

function hasRepeatedHost(fields: HeaderField[]): boolean {
    return fields.filter((field) => field.name === HEADER.HOST).length > MAX_HOST_FIELDS;
}

function requireHost(head: RequestHead): Result<RequestHead, ProtocolError> {
    if (isMissingRequiredHost(head)) {
        return failWith(STATUS_CODE.BAD_REQUEST, HTTP_MESSAGES.missingHost);
    }

    return succeed(head);
}

// RFC 9112 §3.2: o Host é obrigatório a partir do HTTP/1.1; é ele que permite vários sites no mesmo endereço IP.
function isMissingRequiredHost(head: RequestHead): boolean {
    return head.version !== HTTP_VERSION.V1_0 && !head.headers.has(HEADER.HOST);
}
