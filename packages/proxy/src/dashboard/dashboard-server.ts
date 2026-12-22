import { FALLBACK_LOCALE, type Locale } from "@frevo/events";
import type net from "node:net";
import { HEADER, LF } from "../http/constants.js";
import type { RequestHandler } from "../http/handler.js";
import { decodeForMessage } from "../http/received-text.js";
import type { HttpRequest } from "../http/request.js";
import type { HttpResponse } from "../http/response.js";
import { STATUS_CODE } from "../http/status.js";
import { createHttpServer, type HttpServer } from "../server.js";
import { DEFAULT_LOGGER, type Logger } from "../shared/logger.js";
import { createDashboardRoutes, DEFAULT_DASHBOARD_ROUTES_OPTIONS } from "./dashboard-routes.js";
import { sampleMetrics, type DashboardSources } from "./dashboard-sources.js";
import { DASHBOARD_UI_DIRECTORY, isDashboardUiBuilt } from "./dashboard-ui.js";
import { DASHBOARD_MESSAGES } from "./messages.js";

export interface DashboardSettings {
    port: number;
    // O endereço em que ele escuta: por padrão, só o da própria máquina.
    host: string;
    // De quanto em quanto tempo as métricas vão para o stream.
    metricsIntervalMs: number;
    // A pasta do build do painel; sem ele, só a API responde.
    uiDirectory: string;
    logger: Logger;
    // O das respostas de erro desta porta; o do painel é o do navegador de quem o abre.
    locale: Locale;
}

// Só a própria máquina: os eventos levam os cabeçalhos como chegaram, inclusive Authorization e Cookie.
const LOOPBACK_ADDRESS = "127.0.0.1";
// 127.0.0.0/8 e ::1 (RFC 1122 §3.2.1.3 e RFC 4291 §2.5.3).
const LOOPBACK_PATTERN = /^(?:127\.|::1$)/;
// Decisões do dashboard: uma porta própria, separada da do proxy, para não tomar rotas da aplicação; e as métricas a
// cada segundo.
export const DEFAULT_DASHBOARD_SETTINGS: DashboardSettings = {
    port: 8081,
    host: LOOPBACK_ADDRESS,
    metricsIntervalMs: 1_000,
    uiDirectory: DASHBOARD_UI_DIRECTORY,
    logger: DEFAULT_LOGGER,
    locale: FALLBACK_LOCALE,
};
// O nome pedido no Host, com a porta opcional. RFC 3986 §3.2.2: o nome não diferencia maiúsculas de minúsculas.
const LOCAL_HOST_PATTERN = /^(?:localhost|127\.0\.0\.1)(?::\d+)?$/i;
const MISSING_HOST = "-";

export function createDashboardHandler(sources: DashboardSources, options = DEFAULT_DASHBOARD_ROUTES_OPTIONS): RequestHandler {
    return acceptOnlyLocalHosts(acceptOnlyOwnOrigin(createDashboardRoutes(sources, options), options.locale), options.locale);
}

// Se a porta estiver ocupada, o frevo continua atendendo como proxy, só sem o painel.
export function startDashboard(sources: DashboardSources, settings = DEFAULT_DASHBOARD_SETTINGS): HttpServer {
    const { port, host, uiDirectory, logger, locale } = settings;
    const server = createHttpServer(createDashboardHandler(sources, { ...DEFAULT_DASHBOARD_ROUTES_OPTIONS, uiDirectory, locale }), { logger, locale });
    server.on("error", (error) => logger.warn(DASHBOARD_MESSAGES.portUnavailable(port, error.message), { port }));
    server.on("listening", () => feedStream(sources, { server, metricsIntervalMs: settings.metricsIntervalMs }));
    server.on("listening", () => warnAboutExposure(settings));
    server.listen(port, host, () => announceDashboard(server, settings));
    return server;
}

// O endereço anunciado é o que se digita no navegador; o servidor aceita localhost e 127.0.0.1 no Host. A porta é a
// que abriu, e não a configurada: com a porta 0, o sistema escolhe uma livre.
function announceDashboard(server: net.Server, { uiDirectory, logger }: DashboardSettings): void {
    const { port } = server.address() as net.AddressInfo;
    const url = `http://localhost:${port}`;
    logger.info(isDashboardUiBuilt(uiDirectory) ? DASHBOARD_MESSAGES.listening(url) : DASHBOARD_MESSAGES.listeningWithoutUi(url), { port });
}

// O painel não sabe quem alcança a porta: num contêiner, isso depende de como ela foi publicada.
function warnAboutExposure({ host, port, logger }: DashboardSettings): void {
    if (LOOPBACK_PATTERN.test(host)) {
        return;
    }
    logger.warn(DASHBOARD_MESSAGES.exposed(host, `${LOOPBACK_ADDRESS}:${port}:${port}`), { host, port });
}

interface StreamFeed {
    server: net.Server;
    metricsIntervalMs: number;
}

// Enquanto o painel puder se conectar, o stream recebe as quedas e as voltas dos backends e, a cada intervalo, as
// métricas. O unref impede que o timer, sozinho, mantenha o processo vivo.
function feedStream(sources: DashboardSources, { server, metricsIntervalMs }: StreamFeed): void {
    sources.backends.watch((status) => sources.traffic.recordBackend(status));
    const ticker = setInterval(() => sources.traffic.publishMetrics(sampleMetrics(sources)), metricsIntervalMs).unref();
    server.on("close", () => clearInterval(ticker));
}

// Ouvir só no endereço local não basta: num ataque de DNS rebinding, uma página de outro site faz o navegador chamar
// 127.0.0.1 com o nome do site no Host, e lê a resposta como se fosse dela. Recusar outros nomes no Host impede isso.
function acceptOnlyLocalHosts(handle: RequestHandler, locale: Locale): RequestHandler {
    return async (request, connection) => (isLocalHost(request) ? handle(request, connection) : buildForbidden(request, locale));
}

function isLocalHost(request: HttpRequest): boolean {
    return LOCAL_HOST_PATTERN.test(request.headers.get(HEADER.HOST) ?? "");
}

// Contra CSRF: uma página de outro site, aberta no navegador de quem usa o frevo, consegue enviar um POST à 8081 com o
// Host certo, e repetiria as requisições dele, com os cookies e o Authorization. O navegador sempre diz a origem de um
// POST (Fetch Standard, §3.1); um cliente sem navegador, como o curl, não diz, e é atendido.
function acceptOnlyOwnOrigin(handle: RequestHandler, locale: Locale): RequestHandler {
    return async (request, connection) => (isOwnOrigin(request) ? handle(request, connection) : buildForeignOrigin(request, locale));
}

// RFC 6454 §7: o Origin é "esquema://host[:porta]", ou "null" para uma origem opaca, que nunca é a do painel.
function isOwnOrigin(request: HttpRequest): boolean {
    const origin = request.headers.get(HEADER.ORIGIN);
    if (origin === undefined) {
        return true;
    }
    return URL.canParse(origin) && new URL(origin).host === request.headers.get(HEADER.HOST)?.toLowerCase();
}

function buildForeignOrigin(request: HttpRequest, locale: Locale): HttpResponse {
    const origin = decodeForMessage(request.headers.get(HEADER.ORIGIN) ?? MISSING_HOST);
    return { status: STATUS_CODE.FORBIDDEN, body: DASHBOARD_MESSAGES.foreignOrigin(origin)[locale] + LF };
}

function buildForbidden(request: HttpRequest, locale: Locale): HttpResponse {
    const host = decodeForMessage(request.headers.get(HEADER.HOST) ?? MISSING_HOST);
    return { status: STATUS_CODE.FORBIDDEN, body: DASHBOARD_MESSAGES.foreignHost(LOOPBACK_ADDRESS, host)[locale] + LF };
}
