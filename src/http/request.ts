import { fail, succeed, type Failure, type Result } from "../shared/result.js";
import { CRLF, HEAD_TERMINATOR, HEADER, HTTP_VERSION, METHOD } from "./constants.js";
import { STATUS_CODE, type StatusCode } from "./status.js";
import { parseTarget, type RequestTarget } from "./target.js";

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
const HTTP_VERSION_PATTERN = /^HTTP\/(?<major>\d)\.\d$/;
const DIGITS_PATTERN = /^\d+$/;
const SUPPORTED_MAJOR_VERSION = "1";
const SUPPORTED_METHODS: ReadonlySet<string> = new Set([METHOD.GET, METHOD.HEAD, METHOD.POST]);
// RFC 9112 §3 recomenda aceitar request lines de pelo menos 8000 octetos; 16 KiB é o padrão do Node.
const MAX_HEAD_BYTES = 16 * 1024;
const MAX_BODY_BYTES = 1024 * 1024;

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

interface RequestHead extends RequestLine, RequestTarget {
    headers: Map<string, string>;
}

export interface HttpRequest extends RequestHead {
    body: Buffer;
}

interface HeaderField {
    name: string;
    value: string;
}

export interface ProtocolError {
    status: StatusCode;
    message: string;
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
    error: ProtocolError;
}

export type ParseResult = CompleteRequest | IncompleteRequest | InvalidRequest;

const INCOMPLETE: IncompleteRequest = { kind: PARSE_STATUS.INCOMPLETE };

const HEAD_TOO_LARGE: ProtocolError = {
    status: STATUS_CODE.REQUEST_HEADER_FIELDS_TOO_LARGE,
    message: `A cabeça da requisição excede o limite de ${MAX_HEAD_BYTES} bytes`,
};

export function parseRequest(buffer: Buffer): ParseResult {
    const headEnd = buffer.indexOf(HEAD_TERMINATOR_BYTES);
    if (headEnd === NOT_FOUND_INDEX) {
        return waitForHead(buffer);
    }

    const bodyStart = headEnd + HEAD_TERMINATOR_BYTES.length;
    if (bodyStart > MAX_HEAD_BYTES) {
        return invalid(HEAD_TOO_LARGE);
    }

    const headText = buffer.subarray(0, headEnd).toString(HEAD_ENCODING);
    const head = parseHead(headText);
    if (!head.ok) {
        return invalid(head.error);
    }

    return readBody(buffer, bodyStart, head.value);
}

// Sem esse limite, um cliente que nunca envia a linha vazia faria o buffer da conexão crescer até esgotar a memória.
function waitForHead(buffer: Buffer): ParseResult {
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
    const [method, target, version] = parts;

    if (parts.length !== REQUEST_LINE_PART_COUNT || !method || !target || !version) {
        return failWith(STATUS_CODE.BAD_REQUEST, `Request line malformatada: "${line}"`);
    }

    return validateRequestLine({ method, target, version });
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
    const headers = new Map<string, string>();

    for (const line of lines) {
        const field = parseHeaderLine(line);
        if (!field.ok) {
            return field;
        }
        // RFC 9112 §3.2: dois Host tornam ambíguo a qual site a requisição se destina.
        if (field.value.name === HEADER.HOST && headers.has(HEADER.HOST)) {
            return failWith(STATUS_CODE.BAD_REQUEST, "Cabeçalho Host repetido");
        }
        addHeader(headers, field.value);
    }

    return succeed(headers);
}

function parseHeaderLine(line: string): Result<HeaderField, ProtocolError> {
    const separatorIndex = line.indexOf(HEADER_NAME_SEPARATOR);
    if (separatorIndex === NOT_FOUND_INDEX) {
        return failWith(STATUS_CODE.BAD_REQUEST, `Cabeçalho sem "${HEADER_NAME_SEPARATOR}": "${line}"`);
    }

    const name = line.slice(0, separatorIndex);
    // RFC 9112 §5.1: espaço entre o nome e ":" deve ser rejeitado, pois abre brecha para request smuggling.
    if (!TOKEN_PATTERN.test(name)) {
        return failWith(STATUS_CODE.BAD_REQUEST, `Nome de cabeçalho inválido: "${name}"`);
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

// RFC 9112 §3.2: o Host é obrigatório a partir do HTTP/1.1; é ele que permite vários sites no mesmo endereço IP.
function requireHost(head: RequestHead): Result<RequestHead, ProtocolError> {
    if (head.version !== HTTP_VERSION.V1_0 && !head.headers.has(HEADER.HOST)) {
        return failWith(STATUS_CODE.BAD_REQUEST, "Cabeçalho Host ausente, obrigatório a partir do HTTP/1.1");
    }

    return succeed(head);
}

function readBody(buffer: Buffer, bodyStart: number, head: RequestHead): ParseResult {
    const bodyLength = parseBodyLength(head.headers);
    if (!bodyLength.ok) {
        return invalid(bodyLength.error);
    }

    const bodyEnd = bodyStart + bodyLength.value;
    if (buffer.length < bodyEnd) {
        return INCOMPLETE;
    }

    // Bytes além de bodyEnd pertencem à próxima requisição (pipelining) e continuam no buffer.
    const request = { ...head, body: buffer.subarray(bodyStart, bodyEnd) };
    return { kind: PARSE_STATUS.COMPLETE, request, consumedBytes: bodyEnd };
}

function parseBodyLength(headers: Map<string, string>): Result<number, ProtocolError> {
    // RFC 9112 §6.1: sem entender a codificação, ignorar o Transfer-Encoding e usar o Content-Length abriria brecha para request smuggling.
    if (headers.has(HEADER.TRANSFER_ENCODING)) {
        return failWith(STATUS_CODE.NOT_IMPLEMENTED, "Transfer-Encoding não suportado");
    }

    const contentLength = parseContentLength(headers);
    if (!contentLength.ok) {
        return contentLength;
    }
    // Rejeitar antes de o corpo chegar impede que um Content-Length enorme faça o buffer da conexão crescer sem limite.
    if (contentLength.value > MAX_BODY_BYTES) {
        return failWith(STATUS_CODE.CONTENT_TOO_LARGE, `O corpo excede o limite de ${MAX_BODY_BYTES} bytes`);
    }

    return contentLength;
}

function parseContentLength(headers: Map<string, string>): Result<number, ProtocolError> {
    const contentLengthValue = headers.get(HEADER.CONTENT_LENGTH);
    if (contentLengthValue === undefined) {
        return succeed(NO_BODY_LENGTH);
    }

    // RFC 9112 §6.2: Content-Length é só dígitos; Number() aceitaria "1e3", "0x10" e " 5 ".
    if (!DIGITS_PATTERN.test(contentLengthValue)) {
        return failWith(STATUS_CODE.BAD_REQUEST, `Content-Length inválido: "${contentLengthValue}"`);
    }

    return succeed(Number(contentLengthValue));
}

function invalid(error: ProtocolError): InvalidRequest {
    return { kind: PARSE_STATUS.INVALID, error };
}

function failWith(status: StatusCode, message: string): Failure<ProtocolError> {
    return fail({ status, message });
}
