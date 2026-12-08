export const CRLF = "\r\n";
export const LF = "\n";
export const HEAD_TERMINATOR = CRLF + CRLF;
// RFC 9112 §5.1: field-line = field-name ":" OWS field-value OWS.
export const FIELD_NAME_TERMINATOR = ":";
// O que indexOf devolve quando não encontra o que procura.
export const NOT_FOUND_INDEX = -1;

export const HTTP_VERSION = {
    V1_0: "HTTP/1.0",
    V1_1: "HTTP/1.1",
} as const;

export const HEADER = {
    ALLOW: "allow",
    CONNECTION: "connection",
    CONTENT_LENGTH: "content-length",
    CONTENT_TYPE: "content-type",
    HOST: "host",
    TRANSFER_ENCODING: "transfer-encoding",
    X_CONTENT_TYPE_OPTIONS: "x-content-type-options",
} as const;

export const CONNECTION_OPTION = {
    CLOSE: "close",
    KEEP_ALIVE: "keep-alive",
} as const;

export const METHOD = {
    GET: "GET",
    HEAD: "HEAD",
    POST: "POST",
} as const;

export const TRANSFER_CODING = {
    CHUNKED: "chunked",
} as const;
