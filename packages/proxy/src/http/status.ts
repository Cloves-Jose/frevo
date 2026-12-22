export const STATUS_CODE = {
    CONTINUE: 100,
    SWITCHING_PROTOCOLS: 101,
    OK: 200,
    ACCEPTED: 202,
    NO_CONTENT: 204,
    NOT_MODIFIED: 304,
    BAD_REQUEST: 400,
    FORBIDDEN: 403,
    NOT_FOUND: 404,
    METHOD_NOT_ALLOWED: 405,
    REQUEST_TIMEOUT: 408,
    CONTENT_TOO_LARGE: 413,
    TOO_MANY_REQUESTS: 429,
    REQUEST_HEADER_FIELDS_TOO_LARGE: 431,
    INTERNAL_SERVER_ERROR: 500,
    NOT_IMPLEMENTED: 501,
    BAD_GATEWAY: 502,
    SERVICE_UNAVAILABLE: 503,
    GATEWAY_TIMEOUT: 504,
    HTTP_VERSION_NOT_SUPPORTED: 505,
} as const;

export type StatusCode = (typeof STATUS_CODE)[keyof typeof STATUS_CODE];

const UNKNOWN_REASON_PHRASE = "";
// RFC 9110 §15.3.5 e §15.4.5: 204 e 304 nunca têm corpo.
const BODILESS_STATUSES: ReadonlySet<number> = new Set([STATUS_CODE.NO_CONTENT, STATUS_CODE.NOT_MODIFIED]);

export const REASON_PHRASES: Record<StatusCode, string> = {
    [STATUS_CODE.CONTINUE]: "Continue",
    [STATUS_CODE.SWITCHING_PROTOCOLS]: "Switching Protocols",
    [STATUS_CODE.OK]: "OK",
    [STATUS_CODE.ACCEPTED]: "Accepted",
    [STATUS_CODE.NO_CONTENT]: "No Content",
    [STATUS_CODE.NOT_MODIFIED]: "Not Modified",
    [STATUS_CODE.BAD_REQUEST]: "Bad Request",
    [STATUS_CODE.FORBIDDEN]: "Forbidden",
    [STATUS_CODE.NOT_FOUND]: "Not Found",
    [STATUS_CODE.METHOD_NOT_ALLOWED]: "Method Not Allowed",
    [STATUS_CODE.REQUEST_TIMEOUT]: "Request Timeout",
    [STATUS_CODE.CONTENT_TOO_LARGE]: "Content Too Large",
    [STATUS_CODE.TOO_MANY_REQUESTS]: "Too Many Requests",
    [STATUS_CODE.REQUEST_HEADER_FIELDS_TOO_LARGE]: "Request Header Fields Too Large",
    [STATUS_CODE.INTERNAL_SERVER_ERROR]: "Internal Server Error",
    [STATUS_CODE.NOT_IMPLEMENTED]: "Not Implemented",
    [STATUS_CODE.BAD_GATEWAY]: "Bad Gateway",
    [STATUS_CODE.SERVICE_UNAVAILABLE]: "Service Unavailable",
    [STATUS_CODE.GATEWAY_TIMEOUT]: "Gateway Timeout",
    [STATUS_CODE.HTTP_VERSION_NOT_SUPPORTED]: "HTTP Version Not Supported",
};

// RFC 9112 §4: a reason phrase é opcional e só informativa; um status que o frevo não conhece (ex.: 418, vindo
// do backend) sai sem ela, e o cliente se guia pelo número.
export function reasonPhraseOf(status: number): string {
    return isKnownStatus(status) ? REASON_PHRASES[status] : UNKNOWN_REASON_PHRASE;
}

export function isBodilessStatus(status: number): boolean {
    return BODILESS_STATUSES.has(status);
}

function isKnownStatus(status: number): status is StatusCode {
    return status in REASON_PHRASES;
}
