import { CRLF, HEAD_ENCODING, HEAD_TERMINATOR, HEADER, HTTP_VERSION, METHOD, SERIALIZED_FIELD_SEPARATOR } from "./constants.js";

const EMPTY_BODY_LENGTH = 0;
// RFC 9112 §6.3: os campos que determinam o tamanho do corpo. São sempre calculados aqui, a partir do corpo:
// um valor vindo de quem chama poderia mentir.
const BODY_LENGTH_FIELDS: ReadonlySet<string> = new Set([HEADER.CONTENT_LENGTH, HEADER.TRANSFER_ENCODING]);
// RFC 9110 §8.6: métodos que definem um significado para o corpo levam Content-Length mesmo com o corpo vazio.
const METHODS_WITH_CONTENT: ReadonlySet<string> = new Set([METHOD.POST, METHOD.PUT, METHOD.PATCH]);

// A requisição que o frevo envia, como cliente, a outro servidor.
export interface OutgoingRequest {
    method: string;
    target: string;
    headers: ReadonlyMap<string, string>;
    body: Buffer;
}

// O corpo já está inteiro na memória, então o tamanho é conhecido e o Content-Length basta: nunca é preciso chunked.
export function serializeRequest(request: OutgoingRequest): Buffer {
    const requestLine = `${request.method} ${request.target} ${HTTP_VERSION.V1_1}`;
    const headerLines = listRequestFields(request).map(([name, value]) => name + SERIALIZED_FIELD_SEPARATOR + value);
    const head = [requestLine, ...headerLines].join(CRLF) + HEAD_TERMINATOR;

    return Buffer.concat([Buffer.from(head, HEAD_ENCODING), request.body]);
}

// Os campos na ordem em que saem, com o Content-Length calculado: os mesmos que o registro do tráfego descreve.
export function listRequestFields(request: OutgoingRequest): [string, string][] {
    const headers = [...request.headers].filter(([name]) => isCallerDefinedField(name));
    return needsContentLength(request) ? [...headers, [HEADER.CONTENT_LENGTH, String(request.body.length)]] : headers;
}

function isCallerDefinedField(name: string): boolean {
    return !BODY_LENGTH_FIELDS.has(name);
}

// Sem Content-Length nem Transfer-Encoding, o corpo de uma requisição tem tamanho zero (RFC 9112 §6.3).
function needsContentLength(request: OutgoingRequest): boolean {
    return request.body.length > EMPTY_BODY_LENGTH || METHODS_WITH_CONTENT.has(request.method);
}
