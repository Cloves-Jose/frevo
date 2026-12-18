import { DASHBOARD_PATH, FALLBACK_LOCALE, SINCE_PARAM, type ExchangeEvent } from "@frevo/events";
import { CACHE_DIRECTIVE, HEADER, LF, METHOD } from "../http/constants.js";
import type { HttpRequest } from "../http/request.js";
import type { HttpResponse } from "../http/response.js";
import { createRouter, type Router } from "../http/routing.js";
import { EVENT_STREAM_CONTENT_TYPE } from "../http/server-sent-events.js";
import { STATUS_CODE } from "../http/status.js";
import { DEFAULT_SUBSCRIBER_BUFFER_BYTES, EventSubscription } from "./event-stream.js";
import { buildSnapshot, type DashboardSources } from "./dashboard-sources.js";
import { createDashboardUiRoutes, DASHBOARD_UI_DIRECTORY, type DashboardUiOptions } from "./dashboard-ui.js";
import type { TrafficHub } from "./traffic-hub.js";

const JSON_CONTENT_TYPE = "application/json; charset=utf-8";
// JSON Lines (jsonlines.org): um evento por linha, o formato aberto que outras ferramentas leem aos poucos.
const JSON_LINES_CONTENT_TYPE = "application/x-ndjson; charset=utf-8";
const EXPORT_DISPOSITION = 'attachment; filename="frevo-traffic.jsonl"';
const STREAM_POSITION_PATTERN = /^\d+$/;

// A pasta do build do painel é servida depois da API.
export interface DashboardRoutesOptions extends DashboardUiOptions {
    subscriberBufferBytes: number;
}

export const DEFAULT_DASHBOARD_ROUTES_OPTIONS: DashboardRoutesOptions = {
    subscriberBufferBytes: DEFAULT_SUBSCRIBER_BUFFER_BYTES,
    uiDirectory: DASHBOARD_UI_DIRECTORY,
    locale: FALLBACK_LOCALE,
};

export function createDashboardRoutes(sources: DashboardSources, options = DEFAULT_DASHBOARD_ROUTES_OPTIONS): Router {
    const routes = [
        { method: METHOD.GET, path: DASHBOARD_PATH.SNAPSHOT, handle: () => serveSnapshot(sources) },
        { method: METHOD.GET, path: DASHBOARD_PATH.EVENTS, handle: (request: HttpRequest) => streamEvents(sources.traffic, { request, options }) },
        { method: METHOD.GET, path: DASHBOARD_PATH.TRAFFIC_EXPORT, handle: () => exportTraffic(sources.traffic) },
        ...createDashboardUiRoutes(options),
    ];
    return createRouter(routes, options.locale);
}

function serveSnapshot(sources: DashboardSources): HttpResponse {
    return { status: STATUS_CODE.OK, headers: new Map([[HEADER.CONTENT_TYPE, JSON_CONTENT_TYPE]]), body: JSON.stringify(buildSnapshot(sources)) };
}

interface EventsRequest {
    request: HttpRequest;
    options: DashboardRoutesOptions;
}

function streamEvents(hub: TrafficHub, { request, options }: EventsRequest): HttpResponse {
    const after = findStreamPosition(request) ?? hub.currentPosition();
    return {
        status: STATUS_CODE.OK,
        headers: new Map([
            [HEADER.CONTENT_TYPE, EVENT_STREAM_CONTENT_TYPE],
            // WHATWG HTML §9.2: um stream de eventos não deve ser guardado em cache por quem estiver no caminho.
            [HEADER.CACHE_CONTROL, CACHE_DIRECTIVE.NO_CACHE],
        ]),
        body: new EventSubscription(hub, { after, bufferBytes: options.subscriberBufferBytes }),
    };
}

// O Last-Event-ID, que o EventSource envia ao reconectar, prevalece sobre o since da primeira conexão. Sem nenhum dos
// dois, ou com um valor que não é uma posição, o painel recebe só o que chegar daqui em diante.
function findStreamPosition(request: HttpRequest): number | undefined {
    const position = request.headers.get(HEADER.LAST_EVENT_ID) ?? request.query.get(SINCE_PARAM);
    return isStreamPosition(position) ? Number(position) : undefined;
}

// O query é um URLSearchParams, que dá null para um parâmetro ausente.
function isStreamPosition(text: string | null | undefined): text is string {
    return typeof text === "string" && STREAM_POSITION_PATTERN.test(text);
}

function exportTraffic(hub: TrafficHub): HttpResponse {
    return {
        status: STATUS_CODE.OK,
        headers: new Map([
            [HEADER.CONTENT_TYPE, JSON_LINES_CONTENT_TYPE],
            [HEADER.CONTENT_DISPOSITION, EXPORT_DISPOSITION],
        ]),
        body: hub.listExchanges().map(serializeJsonLine).join(""),
    };
}

function serializeJsonLine(event: ExchangeEvent): string {
    return JSON.stringify(event) + LF;
}
