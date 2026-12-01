import { fail, succeed, type Result } from "../shared/result.js";
import { CRLF, HEAD_TERMINATOR, HEADER } from "./constants.js";

// latin1 mapeia cada byte em exatamente um caractere, então a decodificação nunca falha.
const HEAD_ENCODING = "latin1";
const HEAD_TERMINATOR_BYTES = Buffer.from(HEAD_TERMINATOR);
const NOT_FOUND_INDEX = -1;
const REQUEST_LINE_SEPARATOR = " ";
const REQUEST_LINE_PART_COUNT = 3;
const HEADER_NAME_SEPARATOR = ":";
const HEADER_VALUE_JOINER = ", ";
const NO_BODY_LENGTH = 0;
const TOKEN_PATTERN = /^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/;
const HTTP_VERSION_PATTERN = /^HTTP\/\d\.\d$/;
const DIGITS_PATTERN = /^\d+$/;

export const PARSE_STATUS = {
    COMPLETE: "complete",
    INCOMPLETE: "incomplete",
    INVALID: "invalid",
} as const;

interface RequestLine {
    method: string;
    target: string;
    version: string;
}

interface RequestHead extends RequestLine {
    headers: Map<string, string>;
}

export interface HttpRequest extends RequestHead {
    body: Buffer;
}

interface HeaderField {
    name: string;
    value: string;
}

interface CompleteRequest {
    kind: typeof PARSE_STATUS.COMPLETE;
    request: HttpRequest;
    consumedBytes: number;
}

interface IncompleteRequest {
    kind: typeof PARSE_STATUS.INCOMPLETE;
}

interface InvalidRequest {
    kind: typeof PARSE_STATUS.INVALID;
    error: string;
}

export type ParseResult = CompleteRequest | IncompleteRequest | InvalidRequest;

const INCOMPLETE: IncompleteRequest = { kind: PARSE_STATUS.INCOMPLETE };

export function parseRequest(buffer: Buffer): ParseResult {
    const headEnd = buffer.indexOf(HEAD_TERMINATOR_BYTES);
    if (headEnd === NOT_FOUND_INDEX) {
        return INCOMPLETE;
    }

    const headText = buffer.subarray(0, headEnd).toString(HEAD_ENCODING);
    const head = parseHead(headText);
    if (!head.ok) {
        return invalid(head.error);
    }

    const bodyStart = headEnd + HEAD_TERMINATOR_BYTES.length;
    return readBody(buffer, bodyStart, head.value);
}

function parseHead(headText: string): Result<RequestHead> {
    const [requestLineText = "", ...headerLines] = headText.split(CRLF);

    const requestLine = parseRequestLine(requestLineText);
    if (!requestLine.ok) {
        return requestLine;
    }

    const headers = parseHeaders(headerLines);
    if (!headers.ok) {
        return headers;
    }

    return succeed({ ...requestLine.value, headers: headers.value });
}

function parseRequestLine(line: string): Result<RequestLine> {
    const parts = line.split(REQUEST_LINE_SEPARATOR);
    const [method, target, version] = parts;

    if (parts.length !== REQUEST_LINE_PART_COUNT || !method || !target || !version) {
        return fail(`Request line malformatada: "${line}"`);
    }
    if (!TOKEN_PATTERN.test(method)) {
        return fail(`Método inválido: "${method}"`);
    }
    if (!HTTP_VERSION_PATTERN.test(version)) {
        return fail(`Versão HTTP inválida: "${version}"`);
    }

    return succeed({ method, target, version });
}

function parseHeaders(lines: string[]): Result<Map<string, string>> {
    const headers = new Map<string, string>();

    for (const line of lines) {
        const field = parseHeaderLine(line);
        if (!field.ok) {
            return field;
        }
        addHeader(headers, field.value);
    }

    return succeed(headers);
}

function parseHeaderLine(line: string): Result<HeaderField> {
    const separatorIndex = line.indexOf(HEADER_NAME_SEPARATOR);
    if (separatorIndex === NOT_FOUND_INDEX) {
        return fail(`Cabeçalho sem "${HEADER_NAME_SEPARATOR}": "${line}"`);
    }

    const name = line.slice(0, separatorIndex);
    // RFC 9112 §5.1: espaço entre o nome e ":" deve ser rejeitado, pois abre brecha para request smuggling.
    if (!TOKEN_PATTERN.test(name)) {
        return fail(`Nome de cabeçalho inválido: "${name}"`);
    }

    const value = line.slice(separatorIndex + HEADER_NAME_SEPARATOR.length).trim();
    return succeed({ name: name.toLowerCase(), value });
}

// RFC 9110 §5.3: um campo repetido equivale a uma única lista de valores separados por vírgula.
function addHeader(headers: Map<string, string>, field: HeaderField): void {
    const existingValue = headers.get(field.name);
    const combinedValue = existingValue === undefined ? field.value : existingValue + HEADER_VALUE_JOINER + field.value;

    headers.set(field.name, combinedValue);
}

function readBody(buffer: Buffer, bodyStart: number, head: RequestHead): ParseResult {
    const contentLength = parseContentLength(head.headers);
    if (!contentLength.ok) {
        return invalid(contentLength.error);
    }

    const bodyEnd = bodyStart + contentLength.value;
    if (buffer.length < bodyEnd) {
        return INCOMPLETE;
    }

    // Bytes além de bodyEnd pertencem à próxima requisição (pipelining) e continuam no buffer.
    const request = { ...head, body: buffer.subarray(bodyStart, bodyEnd) };
    return { kind: PARSE_STATUS.COMPLETE, request, consumedBytes: bodyEnd };
}

function parseContentLength(headers: Map<string, string>): Result<number> {
    const contentLengthValue = headers.get(HEADER.CONTENT_LENGTH);
    if (contentLengthValue === undefined) {
        return succeed(NO_BODY_LENGTH);
    }

    // RFC 9112 §6.2: Content-Length é só dígitos; Number() aceitaria "1e3", "0x10" e " 5 ".
    if (!DIGITS_PATTERN.test(contentLengthValue)) {
        return fail(`Content-Length inválido: "${contentLengthValue}"`);
    }

    return succeed(Number(contentLengthValue));
}

function invalid(error: string): InvalidRequest {
    return { kind: PARSE_STATUS.INVALID, error };
}
