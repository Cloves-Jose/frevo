import { succeed, type Result } from "../shared/result.js";
import { ChunkedDecoder, NO_BODY_LIMIT } from "./chunked.js";
import { CRLF, HEADER, METHOD, TRANSFER_CODING } from "./constants.js";
import { combineFields, parseHeaderLines, type HeaderField } from "./fields.js";
import { createFixedLengthDecoder, parseContentLength, parseTransferCodings, UNTIL_CLOSE_DECODER, type BodyDecoder } from "./message-body.js";
import { readMessageHead } from "./message-head.js";
import { HTTP_MESSAGES } from "./messages.js";
import { failWith, type PartResult, type ProtocolError } from "./parse-result.js";
import { decodeForMessage } from "./received-text.js";
import { isBodilessStatus, STATUS_CODE } from "./status.js";

// RFC 9112 §4: status-line = HTTP-version SP status-code SP [ reason-phrase ]. Aceita-se também a falta do
// espaço final quando não há reason phrase, como faz a maioria dos clientes.
const STATUS_LINE_PATTERN = /^(?<version>HTTP\/1\.\d) (?<status>[1-5]\d\d)(?: (?<reason>.*))?$/;
const NO_REASON_PHRASE = "";
const INFORMATIONAL_CLASS = 1;
const STATUS_CLASS_DIVISOR = 100;
const NO_BODY = 0;

interface StatusLine {
    version: string;
    status: number;
    reason: string;
}

// headers combina os campos repetidos, para decidir o enquadramento; fields guarda cada linha como chegou, para repassá-la.
export interface ResponseHead extends StatusLine {
    headers: Map<string, string>;
    fields: HeaderField[];
}

// Só a cabeça: o corpo vem depois, aos poucos, pelo decodificador que chooseResponseBodyDecoder escolhe. O status
// de cada ProtocolError descreve a falha do ponto de vista de quem recebeu a mensagem; quem encaminha a resposta
// decide o que dizer ao próprio cliente.
export function parseResponseHead(buffer: Buffer): PartResult<ResponseHead> {
    return readMessageHead(buffer, parseHeadText);
}

// RFC 9110 §15.2: respostas provisórias (100 Continue, 103 Early Hints) são só uma cabeça, e a resposta final vem depois
// delas. O 101 é a exceção: a conexão deixa de ser HTTP.
export function isInterim(head: ResponseHead): boolean {
    return isInformational(head.status) && head.status !== STATUS_CODE.SWITCHING_PROTOCOLS;
}

// RFC 9112 §6.3, na ordem: respostas que nunca têm corpo; Transfer-Encoding; Content-Length; e, sem nenhum
// dos dois, o corpo vai até o servidor fechar a conexão.
export function chooseResponseBodyDecoder(head: ResponseHead, requestMethod: string): Result<BodyDecoder, ProtocolError> {
    if (isInformational(head.status)) {
        return failWith(STATUS_CODE.BAD_GATEWAY, HTTP_MESSAGES.informationalResponse(head.status));
    }
    if (hasNoBody(head, requestMethod)) {
        return succeed(createFixedLengthDecoder(NO_BODY));
    }

    const transferEncoding = head.headers.get(HEADER.TRANSFER_ENCODING);
    if (transferEncoding !== undefined) {
        return chooseChunkedResponseDecoder(head.headers, transferEncoding);
    }
    if (head.headers.has(HEADER.CONTENT_LENGTH)) {
        return chooseFixedLengthResponseDecoder(head.headers);
    }

    return succeed(UNTIL_CLOSE_DECODER);
}

// O tamanho que a cabeça anuncia para o corpo, quando anuncia: só um Content-Length válido, e sem Transfer-Encoding.
// Na resposta a HEAD, é o tamanho do corpo que o GET teria, mesmo que nenhum byte dele venha.
export function findDeclaredLength(head: ResponseHead): number | undefined {
    if (head.headers.has(HEADER.TRANSFER_ENCODING) || !head.headers.has(HEADER.CONTENT_LENGTH)) {
        return undefined;
    }

    const contentLength = parseContentLength(head.headers);
    return contentLength.ok ? contentLength.value : undefined;
}

function parseHeadText(headText: string): Result<ResponseHead, ProtocolError> {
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
        return failWith(STATUS_CODE.BAD_GATEWAY, HTTP_MESSAGES.malformedStatusLine(decodeForMessage(line)));
    }

    return succeed({ version: groups.version, status: Number(groups.status), reason: groups.reason ?? NO_REASON_PHRASE });
}

function isInformational(status: number): boolean {
    return Math.floor(status / STATUS_CLASS_DIVISOR) === INFORMATIONAL_CLASS;
}

// RFC 9110 §9.3.2: a resposta a HEAD traz os campos do GET, mas nunca o corpo, mesmo com Content-Length.
function hasNoBody(head: ResponseHead, requestMethod: string): boolean {
    return requestMethod === METHOD.HEAD || isBodilessStatus(head.status);
}

// RFC 9112 §6.3: com os dois cabeçalhos, a resposta pode ser uma tentativa de response splitting; é tratada como erro.
// Outras codificações (gzip, por exemplo) continuariam aplicadas ao corpo, e o cliente receberia bytes que não sabe ler.
function chooseChunkedResponseDecoder(headers: Map<string, string>, transferEncoding: string): Result<BodyDecoder, ProtocolError> {
    if (headers.has(HEADER.CONTENT_LENGTH)) {
        return failWith(STATUS_CODE.BAD_GATEWAY, HTTP_MESSAGES.bothFramingsInResponse);
    }
    if (!isOnlyChunked(parseTransferCodings(transferEncoding))) {
        return failWith(STATUS_CODE.BAD_GATEWAY, HTTP_MESSAGES.unsupportedResponseCoding(decodeForMessage(transferEncoding)));
    }

    return succeed(new ChunkedDecoder(NO_BODY_LIMIT));
}

function isOnlyChunked(codings: string[]): boolean {
    return codings.length === 1 && codings[0] === TRANSFER_CODING.CHUNKED;
}

function chooseFixedLengthResponseDecoder(headers: Map<string, string>): Result<BodyDecoder, ProtocolError> {
    const contentLength = parseContentLength(headers);
    return contentLength.ok ? succeed(createFixedLengthDecoder(contentLength.value)) : contentLength;
}
