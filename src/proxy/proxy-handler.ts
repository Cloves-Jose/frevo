import { LF } from "../http/constants.js";
import { groupFields } from "../http/fields.js";
import type { RequestHandler } from "../http/handler.js";
import { selectEndToEndFields } from "../http/hop-by-hop.js";
import type { IncomingResponse } from "../http/incoming-response.js";
import { serializeRequest, type OutgoingRequest } from "../http/outgoing-request.js";
import type { ProtocolError } from "../http/parse-result.js";
import type { HttpResponse } from "../http/response.js";
import { STATUS_CODE } from "../http/status.js";
import { fail, type Failure, type Result } from "../shared/result.js";
import type { BackendAddress } from "./backend-address.js";
import { exchangeWithBackend, type BackendRequest, type ExchangeFailure, type ExchangeResult } from "./backend-exchange.js";
import type { BackendHealth } from "./backend-health.js";
import { buildForwardedRequest } from "./forwarded-request.js";
import type { BackendLease, LoadBalancer } from "./load-balancer.js";
import type { PathRewrite } from "./path-rewrite.js";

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
type ForwardResult = Result<IncomingResponse, ProtocolError>;

// Para a conexão do cliente, o proxy é um handler como outro qualquer: recebe a requisição e devolve uma resposta.
export function createProxyHandler(settings: ProxySettings): RequestHandler {
    return async (request, client) => {
        const prepare: PrepareRequest = (backend) =>
            prepareBackendRequest(settings.rewritePath(buildForwardedRequest(request, { client, backend })));
        return respondFromBackend(await forwardToAvailableBackend(settings, prepare));
    };
}

// Um backend que nem aceitou a conexão sai do rodízio, e a requisição vai para o próximo de pé. As tentativas
// terminam porque cada uma tira um backend do rodízio: sem nenhum de pé, o balanceador explica, e o proxy responde 503.
async function forwardToAvailableBackend(settings: ProxySettings, prepare: PrepareRequest): Promise<ForwardResult> {
    const lease = settings.balancer.acquire();
    if (!lease.ok) {
        return fail({ status: STATUS_CODE.SERVICE_UNAVAILABLE, message: lease.error });
    }

    const exchange = await holdingBackend(lease.value, (backend) =>
        exchangeWithBackend({ backend, timeoutMs: settings.timeoutMs }, prepare(backend)),
    );
    if (!isUnreachable(exchange)) {
        return exchange;
    }

    settings.health.markDown(lease.value.backend, exchange.error.message);
    return forwardToAvailableBackend(settings, prepare);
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

function prepareBackendRequest(request: OutgoingRequest): BackendRequest {
    return { method: request.method, bytes: serializeRequest(request) };
}

function respondFromBackend(exchange: ForwardResult): HttpResponse {
    return exchange.ok ? relayResponse(exchange.value) : logAndBuildGatewayError(exchange.error);
}

// A resposta chega ao cliente com o status, a reason phrase e os campos de ponta a ponta do backend; o
// enquadramento e o Connection são da conexão com o cliente, e o ResponseWriter os refaz.
function relayResponse(incoming: IncomingResponse): HttpResponse {
    const headers = selectEndToEndFields(groupFields(incoming.fields));
    return { status: incoming.status, reason: incoming.reason, headers, body: incoming.body };
}

function logAndBuildGatewayError(error: ProtocolError): HttpResponse {
    console.warn(`Resposta ${error.status} do proxy:`, error.message);
    return { status: error.status, body: error.message + LF };
}
