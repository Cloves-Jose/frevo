import { LF } from "../http/constants.js";
import { groupFields } from "../http/fields.js";
import type { RequestHandler } from "../http/handler.js";
import { selectEndToEndFields } from "../http/hop-by-hop.js";
import type { IncomingResponse } from "../http/incoming-response.js";
import { serializeRequest, type OutgoingRequest } from "../http/outgoing-request.js";
import type { ProtocolError } from "../http/parse-result.js";
import type { HttpResponse } from "../http/response.js";
import type { BackendAddress } from "./backend-address.js";
import { exchangeWithBackend, type BackendRequest, type ExchangeResult } from "./backend-exchange.js";
import { buildForwardedRequest } from "./forwarded-request.js";
import type { BackendLease, LoadBalancer } from "./load-balancer.js";
import type { PathRewrite } from "./path-rewrite.js";

// O mesmo prazo de leitura padrão de proxies conhecidos: folgado para um backend em desenvolvimento, que
// pode estar recompilando, e curto o bastante para o cliente não ficar preso a um backend travado.
export const DEFAULT_BACKEND_TIMEOUT_MS = 30_000;

export interface ProxySettings {
    balancer: LoadBalancer;
    timeoutMs: number;
    rewritePath: PathRewrite;
}

type ForwardToBackend = (backend: BackendAddress) => Promise<HttpResponse>;

// Para a conexão do cliente, o proxy é um handler como outro qualquer: recebe a requisição e devolve uma resposta.
export function createProxyHandler(settings: ProxySettings): RequestHandler {
    return (request, client) => holdingBackend(settings.balancer.acquire(), async (backend) => {
        const forwarded = settings.rewritePath(buildForwardedRequest(request, { client, backend }));
        const exchange = await exchangeWithBackend({ backend, timeoutMs: settings.timeoutMs }, prepareBackendRequest(forwarded));
        return respondFromBackend(exchange);
    });
}

// O backend volta ao balanceador em qualquer desfecho: resposta, 502, 504 ou uma exceção inesperada.
async function holdingBackend(lease: BackendLease, forward: ForwardToBackend): Promise<HttpResponse> {
    try {
        return await forward(lease.backend);
    } finally {
        lease.release();
    }
}

function prepareBackendRequest(request: OutgoingRequest): BackendRequest {
    return { method: request.method, bytes: serializeRequest(request) };
}

function respondFromBackend(exchange: ExchangeResult): HttpResponse {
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
