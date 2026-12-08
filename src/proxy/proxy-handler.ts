import { LF } from "../http/constants.js";
import { groupFields } from "../http/fields.js";
import type { RequestHandler } from "../http/handler.js";
import { selectEndToEndFields } from "../http/hop-by-hop.js";
import type { IncomingResponse } from "../http/incoming-response.js";
import { serializeRequest } from "../http/outgoing-request.js";
import type { ProtocolError } from "../http/parse-result.js";
import type { HttpRequest } from "../http/request.js";
import type { HttpResponse } from "../http/response.js";
import { exchangeWithBackend, type BackendRequest, type ExchangeResult, type ProxySettings } from "./backend-exchange.js";
import { buildForwardedRequest } from "./forwarded-request.js";

// O mesmo prazo de leitura padrão de proxies conhecidos: folgado para um backend em desenvolvimento, que
// pode estar recompilando, e curto o bastante para o cliente não ficar preso a um backend travado.
export const DEFAULT_BACKEND_TIMEOUT_MS = 30_000;

// Para a conexão do cliente, o proxy é um handler como outro qualquer: recebe a requisição e devolve uma resposta.
export function createProxyHandler(settings: ProxySettings): RequestHandler {
    return async (request) => respondFromBackend(await exchangeWithBackend(settings, prepareBackendRequest(request, settings)));
}

function prepareBackendRequest(request: HttpRequest, settings: ProxySettings): BackendRequest {
    return { method: request.method, bytes: serializeRequest(buildForwardedRequest(request, settings.backend)) };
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
