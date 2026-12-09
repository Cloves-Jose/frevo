import { HEADER, LF } from "../http/constants.js";
import { groupFields } from "../http/fields.js";
import type { RequestHandler } from "../http/handler.js";
import { selectEndToEndFields } from "../http/hop-by-hop.js";
import type { IncomingResponse } from "../http/incoming-response.js";
import { serializeRequest, type OutgoingRequest } from "../http/outgoing-request.js";
import type { HttpResponse } from "../http/response.js";
import { STATUS_CODE } from "../http/status.js";
import { fail, succeed, type Failure, type Result } from "../shared/result.js";
import type { BackendAddress } from "./backend-address.js";
import { exchangeWithBackend, type BackendRequest, type ExchangeFailure, type ExchangeResult } from "./backend-exchange.js";
import type { BackendHealth } from "./backend-health.js";
import { buildForwardedRequest } from "./forwarded-request.js";
import type { BackendLease, LoadBalancer } from "./load-balancer.js";
import type { PathRewrite } from "./path-rewrite.js";
import {
    appendProxyStatus,
    PROXY_ERROR,
    serializeGeneratedStatus,
    serializeRelayedStatus,
    type GatewayError,
    type GeneratedStatus,
} from "./proxy-status.js";

// O mesmo prazo de leitura padrão de proxies conhecidos: folgado para um backend em desenvolvimento, que
// pode estar recompilando, e curto o bastante para o cliente não ficar preso a um backend travado.
export const DEFAULT_BACKEND_TIMEOUT_MS = 30_000;

export interface ProxySettings {
    balancer: LoadBalancer;
    // A mesma saúde que o balanceador consulta: o handler a atualiza quando um backend não aceita a conexão.
    health: BackendHealth;
    timeoutMs: number;
    rewritePath: PathRewrite;
}

// A requisição de saída depende do backend escolhido (o Host, para um cliente HTTP/1.0 que não o enviou).
type PrepareRequest = (backend: BackendAddress) => BackendRequest;
type ForwardResult = Result<BackendResponse, GatewayError>;

// A resposta e o backend que a deu: com vários backends, o Proxy-Status diz qual deles respondeu.
interface BackendResponse {
    incoming: IncomingResponse;
    backend: BackendAddress;
}

// Sem nenhuma tentativa que tenha falhado nesta requisição, o 503 diz só que não há backend disponível.
const NO_FAILED_ATTEMPT: GeneratedStatus = { error: PROXY_ERROR.DESTINATION_UNAVAILABLE };

// Para a conexão do cliente, o proxy é um handler como outro qualquer: recebe a requisição e devolve uma resposta.
export function createProxyHandler(settings: ProxySettings): RequestHandler {
    return async (request, client) => {
        const prepare: PrepareRequest = (backend) =>
            prepareBackendRequest(settings.rewritePath(buildForwardedRequest(request, { client, backend })));
        return respondFromBackend(await new Forwarding(settings, prepare).toAvailableBackend(NO_FAILED_ATTEMPT));
    };
}

// As tentativas de encaminhar uma requisição. Um backend que nem aceitou a conexão sai do rodízio, e a requisição vai
// para o próximo de pé. As tentativas terminam porque cada uma tira um backend do rodízio: sem nenhum de pé, o
// balanceador explica, e o proxy responde 503 com o motivo da última falha.
class Forwarding {
    constructor(
        private readonly settings: ProxySettings,
        private readonly prepare: PrepareRequest,
    ) {}

    async toAvailableBackend(lastFailure: GeneratedStatus): Promise<ForwardResult> {
        const lease = this.settings.balancer.acquire();
        return lease.ok ? this.toBackend(lease.value) : fail(describeNoBackendAvailable(lease.error, lastFailure));
    }

    private async toBackend(lease: BackendLease): Promise<ForwardResult> {
        const exchange = await holdingBackend(lease, (backend) => this.exchangeWith(backend));
        if (isUnreachable(exchange)) {
            return this.retryWithout(exchange.error);
        }

        return exchange.ok ? succeed({ incoming: exchange.value, backend: lease.backend }) : exchange;
    }

    private exchangeWith(backend: BackendAddress): Promise<ExchangeResult> {
        return exchangeWithBackend({ backend, timeoutMs: this.settings.timeoutMs }, this.prepare(backend));
    }

    private retryWithout(failure: ExchangeFailure): Promise<ForwardResult> {
        this.settings.health.markDown(failure.nextHop, failure.message);
        return this.toAvailableBackend({ error: failure.error, nextHop: failure.nextHop });
    }
}

// O backend volta ao balanceador em qualquer desfecho: resposta, 502, 504 ou uma exceção inesperada.
async function holdingBackend<Outcome>(lease: BackendLease, use: (backend: BackendAddress) => Promise<Outcome>): Promise<Outcome> {
    try {
        return await use(lease.backend);
    } finally {
        lease.release();
    }
}

// Timeout e resposta inválida não entram aqui: com a conexão aberta, o backend pode ter processado a requisição.
function isUnreachable(exchange: ExchangeResult): exchange is Failure<ExchangeFailure> {
    return !exchange.ok && !exchange.error.connected;
}

function describeNoBackendAvailable(outage: string, lastFailure: GeneratedStatus): GatewayError {
    return { ...lastFailure, status: STATUS_CODE.SERVICE_UNAVAILABLE, message: outage };
}

function prepareBackendRequest(request: OutgoingRequest): BackendRequest {
    return { method: request.method, bytes: serializeRequest(request) };
}

function respondFromBackend(result: ForwardResult): HttpResponse {
    return result.ok ? relayResponse(result.value) : logAndBuildGatewayError(result.error);
}

// A resposta chega ao cliente com o status, a reason phrase e os campos de ponta a ponta do backend; o
// enquadramento e o Connection são da conexão com o cliente, e o ResponseWriter os refaz. O Proxy-Status
// com received-status diz que o status veio do backend: um 502 assim não é do frevo.
function relayResponse({ incoming, backend }: BackendResponse): HttpResponse {
    const proxyStatus = serializeRelayedStatus({ receivedStatus: incoming.status, nextHop: backend });
    const headers = appendProxyStatus(selectEndToEndFields(groupFields(incoming.fields)), proxyStatus);
    return { status: incoming.status, reason: incoming.reason, headers, body: incoming.body };
}

function logAndBuildGatewayError(error: GatewayError): HttpResponse {
    console.warn(`Resposta ${error.status} do proxy:`, error.message);
    const headers = new Map([[HEADER.PROXY_STATUS, serializeGeneratedStatus(error)]]);
    return { status: error.status, headers, body: error.message + LF };
}