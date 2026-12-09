import { HEADER } from "../http/constants.js";
import type { FieldValue } from "../http/fields.js";
import type { ProtocolError } from "../http/parse-result.js";
import { serializeAuthority, type BackendAddress } from "./backend-address.js";

// Como o frevo se identifica na lista do Proxy-Status (RFC 9209 §2): um token, que dispensa aspas.
const PROXY_NAME = "frevo";
const PARAMETER_SEPARATOR = "; ";
const STRING_DELIMITER = '"';
const ESCAPE = "\\";

// RFC 9209 §2.3: os tipos de erro que o frevo usa, do vocabulário fechado da RFC. Uma ferramenta que conhece o
// vocabulário sabe, sem ler o corpo, se a falha foi de conexão, de prazo ou de protocolo, e em qual salto.
export const PROXY_ERROR = {
    CONNECTION_REFUSED: "connection_refused",
    CONNECTION_TERMINATED: "connection_terminated",
    CONNECTION_TIMEOUT: "connection_timeout",
    DESTINATION_UNAVAILABLE: "destination_unavailable",
    DNS_ERROR: "dns_error",
    HTTP_PROTOCOL_ERROR: "http_protocol_error",
    HTTP_REQUEST_DENIED: "http_request_denied",
    HTTP_RESPONSE_BODY_SIZE: "http_response_body_size",
    HTTP_RESPONSE_HEADER_SECTION_SIZE: "http_response_header_section_size",
    HTTP_RESPONSE_INCOMPLETE: "http_response_incomplete",
    HTTP_RESPONSE_TIMEOUT: "http_response_timeout",
} as const;

export type ProxyErrorType = (typeof PROXY_ERROR)[keyof typeof PROXY_ERROR];

// O frevo gerou a resposta: o tipo do erro e, se ele chegou a escolher um, o backend envolvido.
export interface GeneratedStatus {
    error: ProxyErrorType;
    nextHop?: BackendAddress;
}

// O frevo só repassou a resposta: o status que recebeu e de qual backend.
export interface RelayedStatus {
    receivedStatus: number;
    nextHop: BackendAddress;
}

// Um erro que o próprio proxy responde: o status, a explicação para quem lê o corpo e o Proxy-Status para as ferramentas.
export interface GatewayError extends ProtocolError, GeneratedStatus {}

// RFC 9209 §2: cada intermediário acrescenta o seu membro ao fim da lista. O de um proxy entre o frevo e o backend,
// que veio com a resposta, é preservado antes do do frevo.
export function appendProxyStatus(headers: ReadonlyMap<string, FieldValue>, member: string): Map<string, FieldValue> {
    const received = headers.get(HEADER.PROXY_STATUS);
    const members = received === undefined ? member : [received, member].flat();
    return new Map([...headers, [HEADER.PROXY_STATUS, members]]);
}

export function serializeGeneratedStatus(status: GeneratedStatus): string {
    return serializeMember([`error=${status.error}`, ...serializeNextHop(status.nextHop)]);
}

export function serializeRelayedStatus(status: RelayedStatus): string {
    return serializeMember([`received-status=${status.receivedStatus}`, ...serializeNextHop(status.nextHop)]);
}

function serializeMember(parameters: string[]): string {
    return [PROXY_NAME, ...parameters].join(PARAMETER_SEPARATOR);
}

// Com vários backends, é o next-hop que diz qual deles falhou, ou qual respondeu.
function serializeNextHop(nextHop: BackendAddress | undefined): string[] {
    return nextHop === undefined ? [] : [`next-hop=${quoteString(serializeAuthority(nextHop))}`];
}

// RFC 8941 §3.3.3: uma string dos Structured Fields vai entre aspas, com a barra invertida e as aspas escapadas.
// Só aceita ASCII imprimível: por isso a explicação em português, com acentos, fica no corpo, e não aqui.
function quoteString(text: string): string {
    const escaped = text.replaceAll(ESCAPE, ESCAPE + ESCAPE).replaceAll(STRING_DELIMITER, ESCAPE + STRING_DELIMITER);
    return STRING_DELIMITER + escaped + STRING_DELIMITER;
}
