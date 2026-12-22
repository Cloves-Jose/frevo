import { DASHBOARD_PATH, FALLBACK_LOCALE, REPLAY_PATH_PATTERN, SINCE_PARAM, type ExchangeEvent, type Locale, type ReplayStarted } from "@frevo/events";
import { CACHE_DIRECTIVE, HEADER, LF, METHOD } from "../http/constants.js";
import type { HttpRequest } from "../http/request.js";
import type { HttpResponse } from "../http/response.js";
import { createRouter, type RouteParams, type Router } from "../http/routing.js";
import { EVENT_STREAM_CONTENT_TYPE } from "../http/server-sent-events.js";
import { STATUS_CODE } from "../http/status.js";
import { REPLAY_RESULT, type Replayer, type ReplayResult } from "../traffic/replay.js";
import { DEFAULT_SUBSCRIBER_BUFFER_BYTES, EventSubscription } from "./event-stream.js";
import { buildSnapshot, type DashboardSources } from "./dashboard-sources.js";
import { createDashboardUiRoutes, DASHBOARD_UI_DIRECTORY, type DashboardUiOptions } from "./dashboard-ui.js";
import { DASHBOARD_MESSAGES } from "./messages.js";
import type { TrafficHub } from "./traffic-hub.js";

const JSON_CONTENT_TYPE = "application/json; charset=utf-8";
// JSON Lines (jsonlines.org): um evento por linha, o formato aberto que outras ferramentas leem aos poucos.
const JSON_LINES_CONTENT_TYPE = "application/x-ndjson; charset=utf-8";
const EXPORT_DISPOSITION = 'attachment; filename="frevo-traffic.jsonl"';
const STREAM_POSITION_PATTERN = /^\d+$/;
// O nome do parâmetro com o id da troca no REPLAY_PATH_PATTERN.
const EXCHANGE_PARAM = "id";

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
        { method: METHOD.POST, path: REPLAY_PATH_PATTERN, handle: (_request: HttpRequest, params: RouteParams) => replayExchange(sources.replay, { params, locale: options.locale }) },
        ...createDashboardUiRoutes(options),
    ];
    return createRouter(routes, options.locale);
}

function serveSnapshot(sources: DashboardSources): HttpResponse {
    return respondWithJson(STATUS_CODE.OK, buildSnapshot(sources));
}

function respondWithJson(status: number, data: unknown): HttpResponse {
    return { status, headers: new Map([[HEADER.CONTENT_TYPE, JSON_CONTENT_TYPE]]), body: JSON.stringify(data) };
}

interface ReplayRequest {
    params: RouteParams;
    locale: Locale;
}

// A repetição segue sozinha: o painel recebe o id da troca nova e a acompanha pelo stream, como qualquer outra.
function replayExchange(replay: Replayer, { params, locale }: ReplayRequest): HttpResponse {
    const exchangeId = params.get(EXCHANGE_PARAM) ?? "";
    const result = replay(exchangeId);
    return isStarted(result) ? respondWithJson(STATUS_CODE.ACCEPTED, { id: result.id } satisfies ReplayStarted) : buildMissingExchange(exchangeId, locale);
}

function isStarted(result: ReplayResult): result is Extract<ReplayResult, { kind: typeof REPLAY_RESULT.STARTED }> {
    return result.kind === REPLAY_RESULT.STARTED;
}

function buildMissingExchange(exchangeId: string, locale: Locale): HttpResponse {
    return { status: STATUS_CODE.NOT_FOUND, body: DASHBOARD_MESSAGES.exchangeNotKept(exchangeId)[locale] + LF };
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
