import { CRLF, HEAD_TERMINATOR, HEADER } from "./constants.js";
import { REASON_PHRASES, type StatusCode } from "./status.js";

const HTTP_VERSION = "HTTP/1.1";
const TEXT_PLAIN_UTF8 = "text/plain; charset=utf-8";

export function buildResponse(statusCode: StatusCode, body: string): string {
    const head = [
        `${HTTP_VERSION} ${statusCode} ${REASON_PHRASES[statusCode]}`,
        `${HEADER.CONTENT_TYPE}: ${TEXT_PLAIN_UTF8}`,
        `${HEADER.CONTENT_LENGTH}: ${Buffer.byteLength(body)}`,
    ].join(CRLF);

    return head + HEAD_TERMINATOR + body;
}
