import type { ProtocolError } from "../http/parse-result.js";
import { STATUS_CODE } from "../http/status.js";
import { serializeAuthority, type BackendAddress } from "./backend-address.js";
import { PROXY_ERROR, type ProxyErrorType } from "@frevo/events";
import type { GatewayError } from "./proxy-status.js";

// Uma falha com o backend: o status que o proxy dá ao cliente (502 ou 504), o tipo de erro da RFC 9209 e o
// backend com que o frevo tentou falar.
export interface BackendFailure extends GatewayError {
    nextHop: BackendAddress;
}

// O que deu errado com o backend: a frase para quem lê o corpo e o tipo de erro da RFC 9209 para as ferramentas.
interface BackendProblem {
    problem: string;
    error: ProxyErrorType;
}

// Dicas para os erros de conexão mais comuns em desenvolvimento; os demais aparecem com a mensagem do sistema.
const CONNECTION_PROBLEMS: ReadonlyMap<string, BackendProblem> = new Map([
    ["ECONNREFUSED", { problem: "recusou a conexão. Confira se ele está rodando e ouvindo nessa porta", error: PROXY_ERROR.CONNECTION_REFUSED }],
    ["ENOTFOUND", { problem: "não foi encontrado. Confira o nome do host", error: PROXY_ERROR.DNS_ERROR }],
    ["ECONNRESET", { problem: "derrubou a conexão antes de terminar a resposta", error: PROXY_ERROR.CONNECTION_TERMINATED }],
]);
const NO_ERROR_CODE = "";
// O limite da cabeça tem tipo próprio na RFC 9209, e o parser o sinaliza pelo status; o resto é erro de protocolo.
const PARSE_FAILURE_ERRORS: ReadonlyMap<number, ProxyErrorType> = new Map([
    [STATUS_CODE.REQUEST_HEADER_FIELDS_TOO_LARGE, PROXY_ERROR.HTTP_RESPONSE_HEADER_SECTION_SIZE],
]);

export function describeConnectionError(error: NodeJS.ErrnoException, backend: BackendAddress): BackendFailure {
    const known = CONNECTION_PROBLEMS.get(error.code ?? NO_ERROR_CODE);
    return describeFailure(backend, known ?? { problem: `falhou: ${error.message}`, error: PROXY_ERROR.DESTINATION_UNAVAILABLE });
}

// O motivo vem do parser como uma frase própria.
export function describeUnreadableResponse(backend: BackendAddress, error: ProtocolError): BackendFailure {
    const problem = `enviou uma resposta que o frevo não conseguiu ler. ${error.message}`;
    return describeFailure(backend, { problem, error: PARSE_FAILURE_ERRORS.get(error.status) ?? PROXY_ERROR.HTTP_PROTOCOL_ERROR });
}

// O backend começou a responder, mas fechou a conexão antes do fim que a própria resposta anunciou.
export function describeTruncatedResponse(backend: BackendAddress): BackendFailure {
    return describeFailure(backend, { problem: "fechou a conexão antes de terminar a resposta", error: PROXY_ERROR.HTTP_RESPONSE_INCOMPLETE });
}

// Só acontece se a conexão fechar sem "end" nem "error": garante que a requisição nunca fica sem resposta.
export function describeUnexpectedClose(backend: BackendAddress): BackendFailure {
    return describeFailure(backend, { problem: "fechou a conexão sem responder", error: PROXY_ERROR.CONNECTION_TERMINATED });
}

// O 504 diz de quem foi a demora: o proxy desistiu de esperar, e o problema está no backend, não no cliente.
export function describeResponseTimeout(backend: BackendAddress, timeoutMs: number): BackendFailure {
    const message = `O backend em ${serializeAuthority(backend)} ficou ${timeoutMs} ms sem começar a responder`;
    return { status: STATUS_CODE.GATEWAY_TIMEOUT, message, error: PROXY_ERROR.HTTP_RESPONSE_TIMEOUT, nextHop: backend };
}

// Sem a conexão aberta, nada foi enviado: o backend sai do rodízio, e a requisição vai para outro.
export function describeConnectTimeout(backend: BackendAddress, timeoutMs: number): BackendFailure {
    const message = `O backend em ${serializeAuthority(backend)} não aceitou a conexão em ${timeoutMs} ms`;
    return { status: STATUS_CODE.GATEWAY_TIMEOUT, message, error: PROXY_ERROR.CONNECTION_TIMEOUT, nextHop: backend };
}

function describeFailure(backend: BackendAddress, { problem, error }: BackendProblem): BackendFailure {
    return { status: STATUS_CODE.BAD_GATEWAY, message: `O backend em ${serializeAuthority(backend)} ${problem}`, error, nextHop: backend };
}
