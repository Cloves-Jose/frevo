import { CRLF, HEAD_TERMINATOR, HEADER } from "./constants.js";

const HTTP_VERSION = "HTTP/1.1";
const TEXT_PLAIN_UTF8 = "text/plain; charset=utf-8";

export const STATUS_CODE = {
    OK: 200,
    BAD_REQUEST: 400,
    NOT_FOUND: 404,
} as const;

export type StatusCode = (typeof STATUS_CODE)[keyof typeof STATUS_CODE];

const REASON_PHRASES: Record<StatusCode, string> = {
    [STATUS_CODE.OK]: "OK",
    [STATUS_CODE.BAD_REQUEST]: "Bad Request",
    [STATUS_CODE.NOT_FOUND]: "Not Found",
};

export function buildResponse(statusCode: StatusCode, body: string): string {
    const head = [
        `${HTTP_VERSION} ${statusCode} ${REASON_PHRASES[statusCode]}`,
        `${HEADER.CONTENT_TYPE}: ${TEXT_PLAIN_UTF8}`,
        `${HEADER.CONTENT_LENGTH}: ${Buffer.byteLength(body)}`,
    ].join(CRLF);

    return head + HEAD_TERMINATOR + body;
}

