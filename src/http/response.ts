import { CONNECTION_OPTION, CRLF, HEAD_TERMINATOR, HEADER, HTTP_VERSION } from "./constants.js";
import { REASON_PHRASES, type StatusCode } from "./status.js";

const TEXT_PLAIN_UTF8 = "text/plain; charset=utf-8";
const NO_BODY = "";
const HEADER_NAME_SEPARATOR = ": ";

export interface HttpResponse {
    status: StatusCode;
    body: string;
    headers?: ReadonlyMap<string, string>;
}

export interface SerializeOptions {
    keepAlive: boolean;
    includeBody: boolean;
}

export function serializeResponse(response: HttpResponse, options: SerializeOptions): string {
    const statusLine = `${HTTP_VERSION.V1_1} ${response.status} ${REASON_PHRASES[response.status]}`;
    const headerLines = [...buildHeaders(response, options)].map(([name, value]) => name + HEADER_NAME_SEPARATOR + value);
    const head = [statusLine, ...headerLines].join(CRLF);

    return head + HEAD_TERMINATOR + (options.includeBody ? response.body : NO_BODY);
}

// Content-Length e Connection descrevem o enquadramento da mensagem, então são sempre calculados aqui e
// sobrescrevem os da aplicação: um valor errado vindo de fora dessincronizaria a conexão.
function buildHeaders(response: HttpResponse, options: SerializeOptions): Map<string, string> {
    const headers = new Map<string, string>([[HEADER.CONTENT_TYPE, TEXT_PLAIN_UTF8], ...(response.headers ?? [])]);
    // RFC 9110 §8.6: a resposta a HEAD informa o tamanho que o corpo teria, mesmo sem enviá-lo.
    headers.set(HEADER.CONTENT_LENGTH, String(Buffer.byteLength(response.body)));
    // Explícito até no HTTP/1.1, onde keep-alive é o padrão: um cliente HTTP/1.0 só mantém a conexão se ler "keep-alive".
    headers.set(HEADER.CONNECTION, options.keepAlive ? CONNECTION_OPTION.KEEP_ALIVE : CONNECTION_OPTION.CLOSE);

    return headers;
}
