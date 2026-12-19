import type { ProtocolError } from "../http/parse-result.js";
import { STATUS_CODE } from "../http/status.js";
import { serializeAuthority, type BackendAddress } from "./backend-address.js";
import { PROXY_ERROR, type ProxyErrorType } from "@frevo/events";
import type { LocalizedText } from "../shared/localized-text.js";
import { PROXY_MESSAGES } from "./messages.js";
import type { GatewayError } from "./proxy-status.js";

// Uma falha com o backend: o status que o proxy dá ao cliente (502 ou 504), o tipo de erro da RFC 9209 e o
// backend com que o frevo tentou falar.
export interface BackendFailure extends GatewayError {
    nextHop: BackendAddress;
}

// O que deu errado com o backend: a frase para quem lê o corpo e o tipo de erro da RFC 9209 para as ferramentas.
interface BackendProblem {
    problem: LocalizedText;
    error: ProxyErrorType;
}

// Dicas para os erros de conexão mais comuns em desenvolvimento; os demais aparecem com a mensagem do sistema.
const CONNECTION_PROBLEMS: ReadonlyMap<string, BackendProblem> = new Map([
    ["ECONNREFUSED", { problem: PROXY_MESSAGES.connectionRefused, error: PROXY_ERROR.CONNECTION_REFUSED }],
    ["ENOTFOUND", { problem: PROXY_MESSAGES.hostNotFound, error: PROXY_ERROR.DNS_ERROR }],
    ["ECONNRESET", { problem: PROXY_MESSAGES.connectionReset, error: PROXY_ERROR.CONNECTION_TERMINATED }],
]);
const NO_ERROR_CODE = "";
// O sistema não deu ao frevo o que uma conexão nova exige: uma porta local, um descritor de arquivo ou memória de rede.
const EXHAUSTED_RESOURCE_CODES: ReadonlySet<string> = new Set(["EADDRINUSE", "EMFILE", "ENOBUFS"]);
// No Linux, é também a falta de portas; mas, para um só dos endereços do nome, costuma ser a máquina sem IPv6.
const NO_LOCAL_ADDRESS_CODE = "EADDRNOTAVAIL";
// O limite da cabeça tem tipo próprio na RFC 9209, e o parser o sinaliza pelo status; o resto é erro de protocolo.
const PARSE_FAILURE_ERRORS: ReadonlyMap<number, ProxyErrorType> = new Map([
    [STATUS_CODE.REQUEST_HEADER_FIELDS_TOO_LARGE, PROXY_ERROR.HTTP_RESPONSE_HEADER_SECTION_SIZE],
]);

export function describeConnectionError(error: NodeJS.ErrnoException, backend: BackendAddress): BackendFailure {
    if (isOwnFailure(error)) {
        return describeOwnFailure(error, backend);
    }
    const known = CONNECTION_PROBLEMS.get(error.code ?? NO_ERROR_CODE);
    return describeFailure(backend, known ?? { problem: PROXY_MESSAGES.connectionFailed(error.message), error: PROXY_ERROR.DESTINATION_UNAVAILABLE });
}

// Nada se sabe do backend: ele não sai do rodízio, e outro teria o mesmo destino.
export function blamesBackend({ error }: BackendFailure): boolean {
    return error !== PROXY_ERROR.PROXY_INTERNAL_ERROR;
}

// O motivo vem do parser como uma frase própria.
export function describeUnreadableResponse(backend: BackendAddress, error: ProtocolError): BackendFailure {
    const problem = PROXY_MESSAGES.unreadableResponse(error.message);
    return describeFailure(backend, { problem, error: PARSE_FAILURE_ERRORS.get(error.status) ?? PROXY_ERROR.HTTP_PROTOCOL_ERROR });
}

// O backend começou a responder, mas fechou a conexão antes do fim que a própria resposta anunciou.
export function describeTruncatedResponse(backend: BackendAddress): BackendFailure {
    return describeFailure(backend, { problem: PROXY_MESSAGES.truncatedResponse, error: PROXY_ERROR.HTTP_RESPONSE_INCOMPLETE });
}

// Só acontece se a conexão fechar sem "end" nem "error": garante que a requisição nunca fica sem resposta.
export function describeUnexpectedClose(backend: BackendAddress): BackendFailure {
    return describeFailure(backend, { problem: PROXY_MESSAGES.closedWithoutResponse, error: PROXY_ERROR.CONNECTION_TERMINATED });
}

// O 504 diz de quem foi a demora: o proxy desistiu de esperar, e o problema está no backend, não no cliente.
export function describeResponseTimeout(backend: BackendAddress, timeoutMs: number): BackendFailure {
    const failure = describeFailure(backend, { problem: PROXY_MESSAGES.responseTimeout(timeoutMs), error: PROXY_ERROR.HTTP_RESPONSE_TIMEOUT });
    return { ...failure, status: STATUS_CODE.GATEWAY_TIMEOUT };
}

// Sem a conexão aberta, nada foi enviado: o backend sai do rodízio, e a requisição vai para outro.
export function describeConnectTimeout(backend: BackendAddress, timeoutMs: number): BackendFailure {
    const failure = describeFailure(backend, { problem: PROXY_MESSAGES.connectTimeout(timeoutMs), error: PROXY_ERROR.CONNECTION_TIMEOUT });
    return { ...failure, status: STATUS_CODE.GATEWAY_TIMEOUT };
}

function isOwnFailure(error: NodeJS.ErrnoException): boolean {
    const codes = listErrorCodes(error);
    return codes.some((code) => EXHAUSTED_RESOURCE_CODES.has(code)) || codes.every((code) => code === NO_LOCAL_ADDRESS_CODE);
}

// Com vários endereços para o mesmo nome (::1 e 127.0.0.1), o Node junta a falha de cada um.
function listErrorCodes(error: NodeJS.ErrnoException): string[] {
    const errors: NodeJS.ErrnoException[] = error instanceof AggregateError ? error.errors : [error];
    return errors.map(({ code }) => code ?? NO_ERROR_CODE);
}

// RFC 9209 §2.3: a falha interna de um intermediário é um 500.
function describeOwnFailure(error: NodeJS.ErrnoException, backend: BackendAddress): BackendFailure {
    const message = PROXY_MESSAGES.outOfResources(serializeAuthority(backend), error.code ?? NO_ERROR_CODE);
    return { status: STATUS_CODE.INTERNAL_SERVER_ERROR, message, error: PROXY_ERROR.PROXY_INTERNAL_ERROR, nextHop: backend };
}

function describeFailure(backend: BackendAddress, { problem, error }: BackendProblem): BackendFailure {
    return { status: STATUS_CODE.BAD_GATEWAY, message: PROXY_MESSAGES.backendFailure(serializeAuthority(backend), problem), error, nextHop: backend };
}
