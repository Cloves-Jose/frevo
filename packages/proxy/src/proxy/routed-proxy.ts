import { FAILED_HOP, PROXY_ERROR, RESPONSE_ORIGIN } from "@frevo/events";
import { HEADER, LF } from "../http/constants.js";
import { scopeLoggerTo, type RequestHandler } from "../http/handler.js";
import { decodeForMessage } from "../http/received-text.js";
import type { HttpResponse, ResponseReport } from "../http/response.js";
import { STATUS_CODE } from "../http/status.js";
import type { Logger } from "../shared/logger.js";
import type { InFlightRequests } from "./in-flight-requests.js";
import { createLoadBalancer } from "./load-balancer.js";
import { createPathReplacer } from "./path-rewrite.js";
import { createProxyHandler, type ProxySettings } from "./proxy-handler.js";
import { serializeGeneratedStatus } from "./proxy-status.js";
import { restoreResponsePaths } from "./response-paths.js";
import { matchesPrefix, sortBySpecificity, type ProxyRoute, type RouteList } from "./route.js";

// O que todas as rotas têm em comum. O balanceador é de cada uma, e a reescrita do caminho, da rota que tem rewriteTo.
export interface SharedProxySettings extends Omit<ProxySettings, "balancer"> {
    inFlight: InFlightRequests;
}

interface RouteHandler {
    prefix: string;
    handle: RequestHandler;
}

const { NOT_FOUND } = STATUS_CODE;
// Para o registro do tráfego: nenhum backend foi procurado.
const NO_ROUTE_REPORT: ResponseReport = {
    origin: RESPONSE_ORIGIN.PROXY,
    error: { type: PROXY_ERROR.DESTINATION_NOT_FOUND, origin: RESPONSE_ORIGIN.PROXY, hop: FAILED_HOP.FREVO, status: NOT_FOUND },
};

// Um proxy por rota, e a escolha entre eles por fora: quem encaminha não sabe que existem outras rotas.
export function createRoutedProxy(routes: RouteList, settings: SharedProxySettings): RequestHandler {
    const handlers = sortBySpecificity(routes).map((route) => createRouteHandler(route, settings));
    const respondWithoutRoute = createNoRouteHandler(routes, settings.logger);
    return (request, client) => {
        const route = handlers.find(({ prefix }) => matchesPrefix(request.target, prefix));
        const handle = route?.handle ?? respondWithoutRoute;
        return handle(request, client);
    };
}

function createRouteHandler(route: ProxyRoute, { inFlight, ...settings }: SharedProxySettings): RouteHandler {
    const balancer = createLoadBalancer(route.strategy, settings.health.poolOf(route.backends), inFlight);
    return { prefix: route.prefix, handle: createRewritingHandler(route, { ...settings, balancer }) };
}

// Ida e volta juntas: o caminho trocado na requisição é desfeito na resposta.
function createRewritingHandler({ prefix, rewriteTo }: ProxyRoute, settings: ProxySettings): RequestHandler {
    if (rewriteTo === undefined) {
        return createProxyHandler(settings);
    }
    const mapping = { from: prefix, to: rewriteTo };
    return restoreResponsePaths(createProxyHandler({ ...settings, rewritePath: createPathReplacer(mapping) }), mapping);
}

function createNoRouteHandler(routes: RouteList, logger: Logger): RequestHandler {
    const prefixes = routes.map(({ prefix }) => prefix).join(", ");
    return async (request) => {
        const message =
            `Nenhuma rota do frevo atende "${decodeForMessage(request.target)}", e a requisição não chegou a nenhum backend. ` +
            `As rotas são: ${prefixes}. Para receber o resto, declare a rota "/"`;
        return logAndBuildNotFound(message, scopeLoggerTo(request, logger));
    };
}

function logAndBuildNotFound(message: string, logger: Logger): HttpResponse {
    logger.warn(`Resposta ${NOT_FOUND} do proxy: ${message}`, { status: NOT_FOUND });
    const headers = new Map([[HEADER.PROXY_STATUS, serializeGeneratedStatus({ error: PROXY_ERROR.DESTINATION_NOT_FOUND })]]);
    return { status: NOT_FOUND, headers, body: message + LF, report: NO_ROUTE_REPORT };
}
