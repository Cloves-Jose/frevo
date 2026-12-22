export const CRLF = "\r\n";
export const LF = "\n";
export const HEAD_TERMINATOR = CRLF + CRLF;
// latin1 mapeia cada byte em exatamente um caractere, e vice-versa: a cabeça é lida e escrita sem perder nem trocar bytes.
export const HEAD_ENCODING = "latin1";
// RFC 9112 §5.1: field-line = field-name ":" OWS field-value OWS.
export const FIELD_NAME_TERMINATOR = ":";
// O espaço depois dos dois-pontos é opcional para quem lê (OWS), mas é a forma que todo cliente espera ver.
export const SERIALIZED_FIELD_SEPARATOR = FIELD_NAME_TERMINATOR + " ";
// O que indexOf devolve quando não encontra o que procura.
export const NOT_FOUND_INDEX = -1;

export const HTTP_VERSION = {
    V1_0: "HTTP/1.0",
    V1_1: "HTTP/1.1",
} as const;

export const HEADER = {
    ALLOW: "allow",
    CACHE_CONTROL: "cache-control",
    CONNECTION: "connection",
    CONTENT_DISPOSITION: "content-disposition",
    CONTENT_LENGTH: "content-length",
    CONTENT_SECURITY_POLICY: "content-security-policy",
    CONTENT_TYPE: "content-type",
    EXPECT: "expect",
    HOST: "host",
    KEEP_ALIVE: "keep-alive",
    LAST_EVENT_ID: "last-event-id",
    LOCATION: "location",
    ORIGIN: "origin",
    PROXY_CONNECTION: "proxy-connection",
    PROXY_STATUS: "proxy-status",
    RETRY_AFTER: "retry-after",
    SET_COOKIE: "set-cookie",
    TE: "te",
    TRANSFER_ENCODING: "transfer-encoding",
    UPGRADE: "upgrade",
    X_CONTENT_TYPE_OPTIONS: "x-content-type-options",
    X_FREVO_CHAOS: "x-frevo-chaos",
    X_FORWARDED_FOR: "x-forwarded-for",
    X_FORWARDED_HOST: "x-forwarded-host",
    X_FORWARDED_PREFIX: "x-forwarded-prefix",
    X_FORWARDED_PROTO: "x-forwarded-proto",
    X_REQUEST_ID: "x-request-id",
} as const;

// RFC 9111 §5.2.2.4: no-cache guarda a resposta, mas a revalida com o servidor antes de cada uso.
export const CACHE_DIRECTIVE = {
    NO_CACHE: "no-cache",
} as const;

export const CONNECTION_OPTION = {
    CLOSE: "close",
    KEEP_ALIVE: "keep-alive",
    UPGRADE: "upgrade",
} as const;

export const METHOD = {
    GET: "GET",
    HEAD: "HEAD",
    POST: "POST",
    PUT: "PUT",
    DELETE: "DELETE",
    PATCH: "PATCH",
    OPTIONS: "OPTIONS",
} as const;

// Os métodos que o frevo atende; os outros recebem 501.
export const SUPPORTED_METHODS: readonly string[] = Object.values(METHOD);

// RFC 9110 §9.2.2: repetir a requisição tem o mesmo efeito que enviá-la uma vez.
export const IDEMPOTENT_METHODS: ReadonlySet<string> = new Set([METHOD.GET, METHOD.HEAD, METHOD.PUT, METHOD.DELETE, METHOD.OPTIONS]);

export const TRANSFER_CODING = {
    CHUNKED: "chunked",
} as const;
