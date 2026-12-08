export const STATUS_CODE = {
    OK: 200,
    NO_CONTENT: 204,
    NOT_MODIFIED: 304,
    BAD_REQUEST: 400,
    NOT_FOUND: 404,
    METHOD_NOT_ALLOWED: 405,
    REQUEST_TIMEOUT: 408,
    CONTENT_TOO_LARGE: 413,
    REQUEST_HEADER_FIELDS_TOO_LARGE: 431,
    INTERNAL_SERVER_ERROR: 500,
    NOT_IMPLEMENTED: 501,
    BAD_GATEWAY: 502,
    HTTP_VERSION_NOT_SUPPORTED: 505,
} as const;

export type StatusCode = (typeof STATUS_CODE)[keyof typeof STATUS_CODE];

export const REASON_PHRASES: Record<StatusCode, string> = {
    [STATUS_CODE.OK]: "OK",
    [STATUS_CODE.NO_CONTENT]: "No Content",
    [STATUS_CODE.NOT_MODIFIED]: "Not Modified",
    [STATUS_CODE.BAD_REQUEST]: "Bad Request",
    [STATUS_CODE.NOT_FOUND]: "Not Found",
    [STATUS_CODE.METHOD_NOT_ALLOWED]: "Method Not Allowed",
    [STATUS_CODE.REQUEST_TIMEOUT]: "Request Timeout",
    [STATUS_CODE.CONTENT_TOO_LARGE]: "Content Too Large",
    [STATUS_CODE.REQUEST_HEADER_FIELDS_TOO_LARGE]: "Request Header Fields Too Large",
    [STATUS_CODE.INTERNAL_SERVER_ERROR]: "Internal Server Error",
    [STATUS_CODE.NOT_IMPLEMENTED]: "Not Implemented",
    [STATUS_CODE.BAD_GATEWAY]: "Bad Gateway",
    [STATUS_CODE.HTTP_VERSION_NOT_SUPPORTED]: "HTTP Version Not Supported",
};
