import { fail, succeed, type Result } from "../shared/result.js";
import { decodeChunkedBody } from "./chunked.js";
import { CRLF, HEADER, METHOD, TRANSFER_CODING } from "./constants.js";
import { combineFields, parseHeaderLines, type HeaderField } from "./fields.js";
import { describeBodyTooLarge, MAX_RESPONSE_BODY_BYTES } from "./limits.js";
import { createFixedLengthReader, parseContentLength, parseTransferCodings, type BodyReader } from "./message-body.js";
import { readMessageHead } from "./message-head.js";
import {
    completePart,
    failWith,
    INCOMPLETE,
    invalid,
    isComplete,
    PARSE_STATUS,
    type CompletePart,
    type IncompleteResult,
    type InvalidResult,
    type PartResult,
    type ProtocolError,
} from "./parse-result.js";
import { decodeForMessage } from "./received-text.js";
import { isBodilessStatus, STATUS_CODE } from "./status.js";

// RFC 9112 §4: status-line = HTTP-version SP status-code SP [ reason-phrase ]. Aceita-se também a falta do
// espaço final quando não há reason phrase, como faz a maioria dos clientes.
const STATUS_LINE_PATTERN = /^(?<version>HTTP\/1\.\d) (?<status>[1-5]\d\d)(?: (?<reason>.*))?$/;
const NO_REASON_PHRASE = "";
const INFORMATIONAL_CLASS = 1;
const STATUS_CLASS_DIVISOR = 100;
const EMPTY_BODY_READER = createFixedLengthReader(0);
const RESPONSE_BODY_TOO_LARGE = describeBodyTooLarge(MAX_RESPONSE_BODY_BYTES);

const TRUNCATED_RESPONSE: ProtocolError = {
    status: STATUS_CODE.BAD_GATEWAY,
    message: "O servidor fechou a conexão antes de terminar a resposta",
};

interface StatusLine {
    version: string;
    status: number;
    reason: string;
}

// headers combina os campos repetidos, para decidir o enquadramento; fields guarda cada linha como chegou, para repassá-la.
interface ResponseHead extends StatusLine {
    headers: Map<string, string>;
    fields: HeaderField[];
}

export interface IncomingResponse extends ResponseHead {
    body: Buffer;
}

// O que define onde o corpo termina e a cabeça não diz: o método da requisição e se o servidor já fechou a conexão.
export interface ResponseContext {
    requestMethod: string;
    connectionClosed: boolean;
}

interface CompleteResponse {
    kind: typeof PARSE_STATUS.COMPLETE;
    response: IncomingResponse;
    consumedBytes: number;
}

export type ResponseParseResult = CompleteResponse | IncompleteResult | InvalidResult;

// O status de cada ProtocolError descreve a falha do ponto de vista de quem recebeu a mensagem; quem encaminha
// a resposta decide o que dizer ao próprio cliente.
export function parseResponse(buffer: Buffer, context: ResponseContext): ResponseParseResult {
    const result = readResponse(buffer, context);
    return isTruncated(result, context) ? invalid(TRUNCATED_RESPONSE) : result;
}

function readResponse(buffer: Buffer, context: ResponseContext): ResponseParseResult {
    const head = readMessageHead(buffer, parseResponseHead);
    if (!isComplete(head)) {
        return head;
    }

    const reader = chooseResponseBodyReader(head.value, context);
    if (!reader.ok) {
        return invalid(reader.error);
    }

    const body = reader.value(buffer.subarray(head.size));
    return isComplete(body) ? completeResponse(head, body) : body;
}

// Quem lê a resposta distingue a cortada das malformadas: o backend começou a responder, mas não terminou.
export function isTruncation(error: ProtocolError): boolean {
    return error === TRUNCATED_RESPONSE;
}

// Com a conexão fechada, nenhum byte novo vai chegar: o que ainda está incompleto nunca vai se completar.
function isTruncated(result: ResponseParseResult, context: ResponseContext): boolean {
    return context.connectionClosed && result.kind === PARSE_STATUS.INCOMPLETE;
}

function completeResponse(head: CompletePart<ResponseHead>, body: CompletePart<Buffer>): CompleteResponse {
    const response = { ...head.value, body: body.value };
    return { kind: PARSE_STATUS.COMPLETE, response, consumedBytes: head.size + body.size };
}

function parseResponseHead(headText: string): Result<ResponseHead, ProtocolError> {
    const [statusLineText = "", ...headerLines] = headText.split(CRLF);

    const statusLine = parseStatusLine(statusLineText);
    if (!statusLine.ok) {
        return statusLine;
    }

    const fields = parseHeaderLines(headerLines);
    if (!fields.ok) {
        return fields;
    }

    return succeed({ ...statusLine.value, headers: combineFields(fields.value), fields: fields.value });
}

function parseStatusLine(line: string): Result<StatusLine, ProtocolError> {
    const groups = STATUS_LINE_PATTERN.exec(line)?.groups;
    if (groups?.version === undefined || groups.status === undefined) {
        return failWith(STATUS_CODE.BAD_GATEWAY, `Status line malformatada: "${decodeForMessage(line)}"`);
    }

    return succeed({ version: groups.version, status: Number(groups.status), reason: groups.reason ?? NO_REASON_PHRASE });
}

// RFC 9112 §6.3, na ordem: respostas que nunca têm corpo; Transfer-Encoding; Content-Length; e, sem nenhum
// dos dois, o corpo vai até o servidor fechar a conexão.
function chooseResponseBodyReader(head: ResponseHead, context: ResponseContext): Result<BodyReader, ProtocolError> {
    if (isInformational(head.status)) {
        return failWith(STATUS_CODE.BAD_GATEWAY, `Resposta informativa (${head.status}) não suportada`);
    }
    if (hasNoBody(head, context)) {
        return succeed(EMPTY_BODY_READER);
    }

    const transferEncoding = head.headers.get(HEADER.TRANSFER_ENCODING);
    if (transferEncoding !== undefined) {
        return chooseChunkedResponseReader(head.headers, transferEncoding);
    }
    if (head.headers.has(HEADER.CONTENT_LENGTH)) {
        return chooseFixedLengthResponseReader(head.headers);
    }

    return succeed((received) => readUntilClose(received, context));
}

// 1xx são respostas provisórias (100 Continue, 103 Early Hints): a resposta final vem depois delas.
function isInformational(status: number): boolean {
    return Math.floor(status / STATUS_CLASS_DIVISOR) === INFORMATIONAL_CLASS;
}

// RFC 9110 §9.3.2: a resposta a HEAD traz os campos do GET, mas nunca o corpo, mesmo com Content-Length.
function hasNoBody(head: ResponseHead, context: ResponseContext): boolean {
    return context.requestMethod === METHOD.HEAD || isBodilessStatus(head.status);
}

// RFC 9112 §6.3: com os dois cabeçalhos, a resposta pode ser uma tentativa de response splitting; é tratada como erro.
// Outras codificações (gzip, por exemplo) continuariam aplicadas ao corpo, e o cliente receberia bytes que não sabe ler.
function chooseChunkedResponseReader(headers: Map<string, string>, transferEncoding: string): Result<BodyReader, ProtocolError> {
    if (headers.has(HEADER.CONTENT_LENGTH)) {
        return failWith(STATUS_CODE.BAD_GATEWAY, "Transfer-Encoding e Content-Length na mesma resposta");
    }
    if (!isOnlyChunked(parseTransferCodings(transferEncoding))) {
        return failWith(STATUS_CODE.BAD_GATEWAY, `Transfer-Encoding não suportado na resposta: "${decodeForMessage(transferEncoding)}"`);
    }

    return succeed((received) => decodeChunkedBody(received, MAX_RESPONSE_BODY_BYTES));
}

function isOnlyChunked(codings: string[]): boolean {
    return codings.length === 1 && codings[0] === TRANSFER_CODING.CHUNKED;
}

function chooseFixedLengthResponseReader(headers: Map<string, string>): Result<BodyReader, ProtocolError> {
    const contentLength = parseContentLength(headers);
    if (!contentLength.ok) {
        return contentLength;
    }
    if (contentLength.value > MAX_RESPONSE_BODY_BYTES) {
        return fail(RESPONSE_BODY_TOO_LARGE);
    }

    return succeed(createFixedLengthReader(contentLength.value));
}

function readUntilClose(received: Buffer, context: ResponseContext): PartResult<Buffer> {
    if (received.length > MAX_RESPONSE_BODY_BYTES) {
        return invalid(RESPONSE_BODY_TOO_LARGE);
    }

    return context.connectionClosed ? completePart(received, received.length) : INCOMPLETE;
}
