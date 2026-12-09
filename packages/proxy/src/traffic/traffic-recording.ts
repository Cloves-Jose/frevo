import type { RequestHandler } from "../http/handler.js";
import type { HandlerResponse } from "../http/response.js";
import { ExchangeTrace } from "./exchange-trace.js";
import { resolveRequestId, withRequestId, withRequestIdHeader } from "./request-id.js";
import type { TrafficSettings } from "./traffic-settings.js";

// Um decorador, como o limite de requisições: observa qualquer handler, das rotas da aplicação ou do proxy, e dá a
// cada requisição um X-Request-Id, que segue para o handler (e daí para o backend) e volta na resposta.
export function recordTraffic(handle: RequestHandler, settings: TrafficSettings): RequestHandler {
    return async (request, connection) => {
        const requestId = resolveRequestId(request);
        const trace = new ExchangeTrace({ id: settings.nextId(), requestId, request, connection }, settings);
        const response = await respondTracing(trace, () => handle(withRequestId(request, requestId), connection));
        return trace.follow(withRequestIdHeader(response, requestId));
    };
}

async function respondTracing(trace: ExchangeTrace, respond: () => Promise<HandlerResponse>): Promise<HandlerResponse> {
    try {
        return await respond();
    } catch (error) {
        return recordAndRethrow(trace, error);
    }
}

// A exceção segue para a conexão, que responde 500 e a registra no log.
function recordAndRethrow(trace: ExchangeTrace, error: unknown): never {
    trace.recordFailure();
    throw error;
}
