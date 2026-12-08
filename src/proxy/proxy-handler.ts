import { LF } from "../http/constants.js";
import { groupFields } from "../http/fields.js";
import type { RequestHandler } from "../http/handler.js";
import { selectEndToEndFields } from "../http/hop-by-hop.js";
import type { IncomingResponse } from "../http/incoming-response.js";
import { serializeRequest, type OutgoingRequest } from "../http/outgoing-request.js";
import type { ProtocolError } from "../http/parse-result.js";
import type { HttpResponse } from "../http/response.js";
import { exchangeWithBackend, type BackendRequest, type ExchangeResult, type ExchangeSettings } from "./backend-exchange.js";
import { buildForwardedRequest } from "./forwarded-request.js";
import type { PathRewrite } from "./path-rewrite.js";

// O mesmo prazo de leitura padrão de proxies conhecidos: folgado para um backend em desenvolvimento, que
// pode estar recompilando, e curto o bastante para o cliente não ficar preso a um backend travado.
export const DEFAULT_BACKEND_TIMEOUT_MS = 30_000;

export interface ProxySettings extends ExchangeSettings {
    rewritePath: PathRewrite;
}

// Para a conexão do cliente, o proxy é um handler como outro qualquer: recebe a requisição e devolve uma resposta.
export function createProxyHandler(settings: ProxySettings): RequestHandler {
    return async (request, client) => {
        const forwarded = settings.rewritePath(buildForwardedRequest(request, { client, backend: settings.backend }));
        return respondFromBackend(await exchangeWithBackend(settings, prepareBackendRequest(forwarded)));
    };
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
