// RFC 9209 §2.3: os tipos de erro que o frevo usa, do vocabulário fechado da RFC. Uma ferramenta que conhece o
// vocabulário sabe, sem ler o corpo, se a falha foi de conexão, de prazo ou de protocolo, e em qual salto. O proxy
// os escreve no Proxy-Status; o dashboard os usa para escolher a explicação de cada erro.
export const PROXY_ERROR = {
    CONNECTION_REFUSED: "connection_refused",
    CONNECTION_TERMINATED: "connection_terminated",
    CONNECTION_TIMEOUT: "connection_timeout",
    // Nenhuma rota atende o caminho: o frevo não sabe a qual backend encaminhar.
    DESTINATION_NOT_FOUND: "destination_not_found",
    DESTINATION_UNAVAILABLE: "destination_unavailable",
    DNS_ERROR: "dns_error",
    HTTP_PROTOCOL_ERROR: "http_protocol_error",
    HTTP_REQUEST_DENIED: "http_request_denied",
    // A requisição do cliente foi recusada por ser inválida, grande ou lenta demais: o status diz qual dos casos.
    HTTP_REQUEST_ERROR: "http_request_error",
    HTTP_RESPONSE_HEADER_SECTION_SIZE: "http_response_header_section_size",
    HTTP_RESPONSE_INCOMPLETE: "http_response_incomplete",
    HTTP_RESPONSE_TIMEOUT: "http_response_timeout",
    // A falha é do próprio frevo, e não do backend: faltou um recurso do sistema (portas, arquivos) para falar com ele.
    PROXY_INTERNAL_ERROR: "proxy_internal_error",
} as const;

export type ProxyErrorType = (typeof PROXY_ERROR)[keyof typeof PROXY_ERROR];
