import type { RequestHandler } from "../http/handler.js";
import type { HandlerResponse } from "../http/response.js";
import { ExchangeTrace } from "./exchange-trace.js";
import { resolveRequestId, withRequestId, withRequestIdHeader } from "./request-id.js";
import type { TrafficSettings } from "./traffic-settings.js";

// Um decorador, como o limite de requisições: observa qualquer handler, das rotas da aplicação ou do proxy, e dá a
// cada requisição um X-Request-Id, que segue para o handler (e daí para o backend) e volta na resposta.
export function recordTraffic(handle: RequestHandler, settings: TrafficSettings): RequestHandler {
    const nextId = createSequence();
    return async (request, connection) => {
        const requestId = resolveRequestId(request);
        const trace = new ExchangeTrace({ id: nextId(), requestId, request, connection }, settings);
        const response = await respondTracing(trace, () => handle(withRequestId(request, requestId), connection));
        return trace.follow(withRequestIdHeader(response, requestId));
    };
}

// A posição de cada troca no fluxo de eventos, na ordem em que as requisições chegam ao handler.
function createSequence(): () => string {
    let last = 0;
    return () => String(++last);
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
