import { CONNECTION_OPTION, CRLF, HEAD_TERMINATOR, HEADER, HTTP_VERSION } from "./constants.js";
import { REASON_PHRASES, type StatusCode } from "./status.js";

const TEXT_PLAIN_UTF8 = "text/plain; charset=utf-8";
const NO_BODY = "";

export interface HttpResponse {
    status: StatusCode;
    body: string;
}

export interface SerializeOptions {
    keepAlive: boolean;
    includeBody: boolean;
}

export function serializeResponse(response: HttpResponse, options: SerializeOptions): string {
    const connection = options.keepAlive ? CONNECTION_OPTION.KEEP_ALIVE : CONNECTION_OPTION.CLOSE;
    const head = [
        `${HTTP_VERSION.V1_1} ${response.status} ${REASON_PHRASES[response.status]}`,
        `${HEADER.CONTENT_TYPE}: ${TEXT_PLAIN_UTF8}`,
        // RFC 9110 §8.6: a resposta a HEAD informa o tamanho que o corpo teria, mesmo sem enviá-lo.
        `${HEADER.CONTENT_LENGTH}: ${Buffer.byteLength(response.body)}`,
        // Explícito até no HTTP/1.1, onde keep-alive é o padrão: um cliente HTTP/1.0 só mantém a conexão se ler "keep-alive".
        `${HEADER.CONNECTION}: ${connection}`,
    ].join(CRLF);

    return head + HEAD_TERMINATOR + (options.includeBody ? response.body : NO_BODY);
}
