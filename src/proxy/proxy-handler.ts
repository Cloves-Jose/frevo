import type { Readable } from "node:stream";
import { HEADER, LF } from "../http/constants.js";
import { groupFields } from "../http/fields.js";
import type { RequestHandler } from "../http/handler.js";
import { selectEndToEndFields } from "../http/hop-by-hop.js";
import { findDeclaredLength, type ResponseHead } from "../http/incoming-response.js";
import { serializeRequest, type OutgoingRequest } from "../http/outgoing-request.js";
import type { HttpResponse, OpenEndedBody, StreamedBody } from "../http/response.js";
import { STATUS_CODE } from "../http/status.js";
import { fail, succeed, type Failure, type Result } from "../shared/result.js";
import type { BackendAddress } from "./backend-address.js";
import {
    exchangeWithBackend,
    type BackendRequest,
    type BackendTimeouts,
    type ExchangeFailure,
    type ExchangeResult,
    type IncomingResponse,
} from "./backend-exchange.js";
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

export interface ProxySettings {
    balancer: LoadBalancer;
    // A mesma saúde que o balanceador consulta: o handler a atualiza quando um backend não aceita a conexão.
    health: BackendHealth;
    timeouts: BackendTimeouts;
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
        return exchangeWithBackend({ backend, timeouts: this.settings.timeouts }, this.prepare(backend));
    }

    private retryWithout(failure: ExchangeFailure): Promise<ForwardResult> {
        this.settings.health.markDown(failure.nextHop, failure.message);
        return this.toAvailableBackend({ error: failure.error, nextHop: failure.nextHop });
    }
}

// O backend volta ao balanceador em qualquer desfecho. Na falha (502, 504 ou uma exceção inesperada), logo; na
// resposta, só quando o corpo termina de passar ou é descartado, porque um stream longo (SSE) ainda ocupa o backend.
async function holdingBackend(lease: BackendLease, exchange: (backend: BackendAddress) => Promise<ExchangeResult>): Promise<ExchangeResult> {
    try {
        return releaseAfterExchange(await exchange(lease.backend), lease);
    } catch (error) {
        lease.release();
        throw error;
    }
}

function releaseAfterExchange(exchange: ExchangeResult, lease: BackendLease): ExchangeResult {
    if (exchange.ok) {
        exchange.value.body.once("close", () => lease.release());
    } else {
        lease.release();
    }
    return exchange;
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
    const { head, body } = incoming;
    const proxyStatus = serializeRelayedStatus({ receivedStatus: head.status, nextHop: backend });
    const headers = appendProxyStatus(selectEndToEndFields(groupFields(head.fields)), proxyStatus);
    return { status: head.status, reason: head.reason, headers, body: relayBody(head, body) };
}

// Com o tamanho anunciado pelo backend, o cliente recebe o mesmo Content-Length (na resposta a HEAD também, que
// descreve o corpo do GET); sem ele, o corpo segue em chunks, ou até o fechamento para um cliente HTTP/1.0.
function relayBody(head: ResponseHead, body: Readable): StreamedBody | OpenEndedBody {
    const source = { open: () => body, discard: () => body.destroy() };
    const length = findDeclaredLength(head);
    return length === undefined ? source : { ...source, length };
}

function logAndBuildGatewayError(error: GatewayError): HttpResponse {
    console.warn(`Resposta ${error.status} do proxy:`, error.message);
    const headers = new Map([[HEADER.PROXY_STATUS, serializeGeneratedStatus(error)]]);
    return { status: error.status, headers, body: error.message + LF };
}