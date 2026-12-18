import { FAILED_HOP, FREVO_ERROR } from "@frevo/events";
import type { RequestHandler } from "../http/handler.js";
import { buildInternalErrorResponse, type HandlerResponse, type HttpResponse } from "../http/response.js";
import { describeError } from "../shared/logger.js";
import { ExchangeTrace } from "./exchange-trace.js";
import { TRAFFIC_MESSAGES } from "./messages.js";
import { resolveRequestId, withRequestId, withRequestIdHeader } from "./request-id.js";
import type { TrafficSettings } from "./traffic-settings.js";

// Quem falhou: a requisição, pelo X-Request-Id, e onde registrar.
interface FailedRequest {
    requestId: string;
    settings: TrafficSettings;
}

// Um decorador, como o limite de requisições: observa qualquer handler, das rotas da aplicação ou do proxy, e dá a
// cada requisição um X-Request-Id, que segue para o handler (e daí para o backend) e volta na resposta.
export function recordTraffic(handle: RequestHandler, settings: TrafficSettings): RequestHandler {
    return async (request, connection) => {
        const requestId = resolveRequestId(request);
        const trace = new ExchangeTrace({ id: settings.nextId(), requestId, request, connection }, settings);
        const response = await respondSafely(() => handle(withRequestId(request, requestId), connection), { requestId, settings });
        return trace.follow(withRequestIdHeader(response, requestId));
    };
}

// O 500 sai daqui, e não da conexão: só aqui o X-Request-Id já existe, para ir na resposta e no log da falha.
async function respondSafely(respond: () => Promise<HandlerResponse>, failed: FailedRequest): Promise<HandlerResponse> {
    try {
        return await respond();
    } catch (error) {
        return logAndBuildInternalError(error, failed);
    }
}

function logAndBuildInternalError(error: unknown, { requestId, settings }: FailedRequest): HttpResponse {
    settings.logger.error(TRAFFIC_MESSAGES.requestFailed, { requestId, ...describeError(error) });
    const { origin, locale } = settings;
    const response = buildInternalErrorResponse(locale);
    const failure = { type: FREVO_ERROR.INTERNAL_ERROR, origin, hop: FAILED_HOP.FREVO, status: response.status };
    return { ...response, report: { origin, error: failure } };
}
