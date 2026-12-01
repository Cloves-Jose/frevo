export const CRLF = "\r\n";
export const LF = "\n";
export const HEAD_TERMINATOR = CRLF + CRLF;

export const HEADER = {
    CONTENT_LENGTH: "content-length",
    CONTENT_TYPE: "content-type",
    TRANSFER_ENCODING: "transfer-encoding",
} as const;

export const METHOD = {
    GET: "GET",
    POST: "POST",
} as const;
