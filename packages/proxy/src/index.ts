#!/usr/bin/env node
import { createPerLocale, RESPONSE_ORIGIN } from "@frevo/events";
import { applyChaos, chaosEnvironmentIn } from "./chaos/apply-chaos.js";
import { NO_CHAOS, type ChaosSettings } from "./chaos/chaos-settings.js";
import { answerInformationRequest } from "./cli-information.js";
import { findRequestedLocale } from "./cli.js";
import type { ProxyOptions } from "./config/resolve-settings.js";
import { describeConfiguration } from "./configuration.js";
import { NO_BACKENDS, type BackendSource } from "./dashboard/dashboard-sources.js";
import { DEFAULT_DASHBOARD_SETTINGS, startDashboard } from "./dashboard/dashboard-server.js";
import { TrafficHub } from "./dashboard/traffic-hub.js";
import { TrafficMetrics } from "./dashboard/traffic-metrics.js";
import type { RequestHandler } from "./http/handler.js";
import { respondToRefusalsIn, type RefusalHandler } from "./http/refusal.js";
import { FORWARDING_PHRASES, FREVO_MESSAGES } from "./messages.js";
import { serializeAuthority } from "./proxy/backend-address.js";
import { BackendBoard } from "./proxy/backend-board.js";
import { BackendHealth } from "./proxy/backend-health.js";
import { createConnectionPool, DEFAULT_POOL_SETTINGS, NO_REUSE } from "./proxy/connection-pool.js";
import { DEFAULT_PROBE_SETTINGS, HealthProbes } from "./proxy/health-probe.js";
import { InFlightRequests } from "./proxy/in-flight-requests.js";
import { ROOT_PREFIX } from "./proxy/path-mapping.js";
import { markRefusalsAsProxy } from "./proxy/proxy-status.js";
import { listBackends, type ProxyRoute } from "./proxy/route.js";
import { createRoutedProxy } from "./proxy/routed-proxy.js";
import { createApplicationRouter } from "./router.js";
import { createHttpServer, trackOpenConnections } from "./server.js";
import { SYSTEM_WALL_CLOCK } from "./shared/clock.js";
import { detectSystemLocale } from "./shared/language.js";
import type { LocalizedText } from "./shared/localized-text.js";
import { createLogger, type Logger } from "./shared/logger.js";
import { SHUTDOWN_DEADLINE_MS, shutDownOnSignals } from "./shutdown.js";
import { readStartup } from "./startup.js";
import { recordRefusals } from "./traffic/refusal-recording.js";
import { createReplayer, type Replayer } from "./traffic/replay.js";
import { RequestArchive } from "./traffic/request-archive.js";
import { recordTraffic } from "./traffic/traffic-recording.js";
import { AccessLog } from "./traffic/access-log.js";
import { recordToAll, trafficSettingsFor, type TrafficOutput } from "./traffic/traffic-settings.js";

const SUCCESS_EXIT_CODE = 0;
const FAILURE_EXIT_CODE = 1;
const FIRST_USER_ARGUMENT = 2;
const PORT_IN_USE_CODE = "EADDRINUSE";

// O que muda entre os dois modos: quem atende, como a conexão responde às próprias recusas, de onde vêm os backends e
// como uma troca é repetida.
interface ServingMode {
    handle: RequestHandler;
    refuse: RefusalHandler;
    backends: BackendSource;
    replay: Replayer;
}

const userArguments = process.argv.slice(FIRST_USER_ARGUMENT);
const requestedLocale = findRequestedLocale(userArguments) ?? detectSystemLocale();
const information = answerInformationRequest(userArguments, requestedLocale);
if (information !== undefined) {
    exitWithInformation(information);
}
const startup = await readStartup(userArguments, { directory: process.cwd(), locale: requestedLocale });
if (!startup.ok) {
    const { message, locale } = startup.error;
    exitWithError(message[locale]);
}
const { settings, configNotice } = startup.value;
const { ports, maxBodyBytes, locale } = settings;
const logger = createLogger(settings.log);
// Dito na partida porque o arquivo é código que acabou de rodar, e porque explica opções que ninguém digitou.
if (configNotice !== undefined) {
    logger.info(configNotice);
}

// O dashboard acompanha o tráfego dos dois modos: o hub guarda as trocas, e as métricas as contam; o log de acesso
// escreve uma linha por troca. O arquivo guarda as requisições, para o painel pedir que sejam repetidas.
const traffic = new TrafficHub();
const metrics = new TrafficMetrics();
const archive = new RequestArchive();
const mode = chooseMode(settings.proxy, { recorder: recordToAll([traffic, metrics, new AccessLog(logger)]), logger, locale, archive });
const server = createHttpServer(mode.handle, { refuse: mode.refuse, maxBodyBytes, logger, locale });
const openConnections = trackOpenConnections(server);
server.on("error", (error: NodeJS.ErrnoException) => exitWithError(describeListenFailure(error, ports.frevo)[locale]));
server.listen(ports.frevo, () => logger.info(FREVO_MESSAGES.listening(ports.frevo), { port: ports.frevo }));
const dashboard = startDashboard(
    {
        traffic,
        metrics,
        backends: mode.backends,
        openConnections,
        configuration: describeConfiguration(settings),
        wallClock: SYSTEM_WALL_CLOCK,
        replay: mode.replay,
    },
    { ...DEFAULT_DASHBOARD_SETTINGS, port: ports.dashboard, host: settings.dashboardHost, logger, locale },
);
shutDownOnSignals({ server, dashboard, deadlineMs: SHUTDOWN_DEADLINE_MS, logger });

// Com backends, o frevo é um reverse proxy que distribui as requisições entre eles; sem, atende as rotas da própria aplicação.
function chooseMode(proxy: ProxyOptions | undefined, output: TrafficOutput): ServingMode {
    return proxy === undefined ? serveApplication(output) : serveProxy(proxy, output);
}

// As respostas e as recusas registradas com as mesmas configurações: os ids das trocas vêm de uma sequência só.
function serveApplication(output: TrafficOutput): ServingMode {
    output.logger.info(FREVO_MESSAGES.applicationMode);
    const traffic = trafficSettingsFor(output, RESPONSE_ORIGIN.APPLICATION);
    const router = createApplicationRouter(output.locale);
    return {
        handle: recordTraffic(router, traffic),
        refuse: recordRefusals(respondToRefusalsIn(output.locale), traffic),
        backends: NO_BACKENDS,
        replay: createReplayer(router, traffic),
    };
}

function serveProxy(proxy: ProxyOptions, output: TrafficOutput): ServingMode {
    const { routes, rewritePath, timeouts, reuseConnections } = proxy;
    const { logger, locale } = output;
    announceProxy(proxy, logger);
    const health = watchBackends(proxy, logger);
    const inFlight = new InFlightRequests();
    const connections = createConnectionPool(health, reuseConnections ? DEFAULT_POOL_SETTINGS : NO_REUSE);
    const proxyHandler = createRoutedProxy(routes, { health, connections, inFlight, rewritePath, timeouts, logger, locale });
    // A latência por fora do limite de requisições: é a do caminho até o frevo, e um 429 também a percorre.
    const handle = applyChaos(proxy.limitRate(proxyHandler, { logger, locale }), proxy.chaos, chaosEnvironmentIn(locale));
    const traffic = trafficSettingsFor(output, RESPONSE_ORIGIN.PROXY);
    return {
        // Por fora do limite de requisições: um 429 também é tráfego.
        handle: recordTraffic(handle, traffic),
        refuse: recordRefusals(markRefusalsAsProxy(respondToRefusalsIn(locale)), traffic),
        backends: new BackendBoard(health, inFlight, routes),
        replay: createReplayer(handle, traffic),
    };
}

// As sondas rodam enquanto o processo viver, inclusive no encerramento: as requisições em andamento ainda precisam de um
// backend.
function watchBackends({ routes }: ProxyOptions, logger: Logger): BackendHealth {
    const health = new BackendHealth(listBackends(routes), { wallClock: SYSTEM_WALL_CLOCK, logger });
    new HealthProbes(health, DEFAULT_PROBE_SETTINGS).start();
    return health;
}

function announceProxy({ routes, chaos }: ProxyOptions, logger: Logger): void {
    routes.forEach((route) => logger.info(describeRoute(route), { route: route.prefix, strategy: route.strategy }));
    warnAboutChaos(chaos, logger);
}

// "Encaminhando para http://localhost:3000 (round-robin)"; com rotas, "Encaminhando /api para ..., como /v1 (round-robin)".
function describeRoute({ prefix, backends, strategy, rewriteTo }: ProxyRoute): LocalizedText {
    const addresses = backends.map((backend) => `http://${serializeAuthority(backend)}`).join(", ");
    const route = { prefix: prefix === ROOT_PREFIX ? undefined : prefix, addresses, rewriteTo, strategy };
    return createPerLocale((locale) => FORWARDING_PHRASES[locale](route));
}

// Um aviso, e não uma informação: o chaos esquecido ligado parece um problema do backend.
function warnAboutChaos(chaos: ChaosSettings, logger: Logger): void {
    if (chaos === NO_CHAOS) {
        return;
    }
    const { latency, faults } = chaos;
    const parameters = { ...latency, ...faults };
    logger.warn(FREVO_MESSAGES.chaosEnabled(describeParameters(parameters)), parameters);
}

// "latencyMs=300 jitterMs=200 error=10 drop=5 cut=5"
function describeParameters(parameters: Readonly<Record<string, number>>): string {
    return Object.entries(parameters).map(([name, value]) => `${name}=${value}`).join(" ");
}

// O erro mais comum da partida é outro programa, ou outro frevo, na porta; os demais mostram a causa do sistema.
function describeListenFailure(error: NodeJS.ErrnoException, port: number): LocalizedText {
    return error.code === PORT_IN_USE_CODE ? FREVO_MESSAGES.portInUse(port) : FREVO_MESSAGES.listenFailure(port, error.message);
}

function exitWithInformation(information: string): never {
    console.log(information);
    process.exit(SUCCESS_EXIT_CODE);
}

function exitWithError(message: string): never {
    console.error(message);
    process.exit(FAILURE_EXIT_CODE);
}
