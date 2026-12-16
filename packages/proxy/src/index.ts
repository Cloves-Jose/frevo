#!/usr/bin/env node
import { RESPONSE_ORIGIN } from "@frevo/events";
import { applyChaos } from "./chaos/apply-chaos.js";
import { NO_CHAOS, type ChaosSettings } from "./chaos/chaos-settings.js";
import { answerInformationRequest } from "./cli-information.js";
import type { ProxyOptions } from "./config/resolve-settings.js";
import { describeConfiguration } from "./configuration.js";
import { NO_BACKENDS, type BackendSource } from "./dashboard/dashboard-sources.js";
import { DEFAULT_DASHBOARD_SETTINGS, startDashboard } from "./dashboard/dashboard-server.js";
import { TrafficHub } from "./dashboard/traffic-hub.js";
import { TrafficMetrics } from "./dashboard/traffic-metrics.js";
import type { RequestHandler } from "./http/handler.js";
import { RESPOND_TO_REFUSAL, type RefusalHandler } from "./http/refusal.js";
import { serializeAuthority } from "./proxy/backend-address.js";
import { BackendBoard } from "./proxy/backend-board.js";
import { BackendHealth } from "./proxy/backend-health.js";
import { DEFAULT_PROBE_SETTINGS, HealthProbes } from "./proxy/health-probe.js";
import { InFlightRequests } from "./proxy/in-flight-requests.js";
import { ROOT_PREFIX } from "./proxy/path-mapping.js";
import { markRefusalsAsProxy } from "./proxy/proxy-status.js";
import { listBackends, type ProxyRoute } from "./proxy/route.js";
import { createRoutedProxy } from "./proxy/routed-proxy.js";
import { route } from "./router.js";
import { createHttpServer, trackOpenConnections } from "./server.js";
import { SYSTEM_WALL_CLOCK } from "./shared/clock.js";
import { createLogger, type Logger } from "./shared/logger.js";
import { SHUTDOWN_DEADLINE_MS, shutDownOnSignals } from "./shutdown.js";
import { readStartup } from "./startup.js";
import { recordRefusals } from "./traffic/refusal-recording.js";
import { recordTraffic } from "./traffic/traffic-recording.js";
import { AccessLog } from "./traffic/access-log.js";
import { recordToAll, trafficSettingsFor, type TrafficOutput } from "./traffic/traffic-settings.js";

const SUCCESS_EXIT_CODE = 0;
const FAILURE_EXIT_CODE = 1;
const FIRST_USER_ARGUMENT = 2;
const PORT_IN_USE_CODE = "EADDRINUSE";
const APPLICATION_MODE_HINT = "Sem backend, o frevo atende só as próprias rotas de exemplo. Para encaminhar: --target localhost:3000";

// O que muda entre os dois modos: quem atende, como a conexão responde às próprias recusas e de onde vêm os backends.
interface ServingMode {
    handle: RequestHandler;
    refuse: RefusalHandler;
    backends: BackendSource;
}

const userArguments = process.argv.slice(FIRST_USER_ARGUMENT);
const information = answerInformationRequest(userArguments);
if (information !== undefined) {
    exitWithInformation(information);
}
const startup = await readStartup(userArguments, process.cwd());
if (!startup.ok) {
    exitWithError(startup.error);
}
const { settings, configDescription } = startup.value;
const { ports, maxBodyBytes } = settings;
const logger = createLogger(settings.log);
// Dito na partida porque o arquivo é código que acabou de rodar, e porque explica opções que ninguém digitou.
if (configDescription !== undefined) {
    logger.info(`Configuração lida de ${configDescription}`);
}

// O dashboard acompanha o tráfego dos dois modos: o hub guarda as trocas, e as métricas as contam; o log de acesso
// escreve uma linha por troca.
const traffic = new TrafficHub();
const metrics = new TrafficMetrics();
const mode = chooseMode(settings.proxy, { recorder: recordToAll([traffic, metrics, new AccessLog(logger)]), logger });
const server = createHttpServer(mode.handle, { refuse: mode.refuse, maxBodyBytes, logger });
const openConnections = trackOpenConnections(server);
server.on("error", (error: NodeJS.ErrnoException) => exitWithError(describeListenFailure(error, ports.frevo)));
server.listen(ports.frevo, () => logger.info(`Ouvindo na porta ${ports.frevo}`, { port: ports.frevo }));
const dashboard = startDashboard(
    { traffic, metrics, backends: mode.backends, openConnections, configuration: describeConfiguration(settings), wallClock: SYSTEM_WALL_CLOCK },
    { ...DEFAULT_DASHBOARD_SETTINGS, port: ports.dashboard, host: settings.dashboardHost, logger },
);
shutDownOnSignals({ server, dashboard, deadlineMs: SHUTDOWN_DEADLINE_MS, logger });

// Com backends, o frevo é um reverse proxy que distribui as requisições entre eles; sem, atende as rotas da própria aplicação.
function chooseMode(proxy: ProxyOptions | undefined, output: TrafficOutput): ServingMode {
    return proxy === undefined ? serveApplication(output) : serveProxy(proxy, output);
}

// As respostas e as recusas registradas com as mesmas configurações: os ids das trocas vêm de uma sequência só.
function serveApplication(output: TrafficOutput): ServingMode {
    output.logger.info(APPLICATION_MODE_HINT);
    const traffic = trafficSettingsFor(output, RESPONSE_ORIGIN.APPLICATION);
    return {
        handle: recordTraffic(route, traffic),
        refuse: recordRefusals(RESPOND_TO_REFUSAL, traffic),
        backends: NO_BACKENDS,
    };
}

function serveProxy(proxy: ProxyOptions, output: TrafficOutput): ServingMode {
    const { routes, rewritePath, timeouts } = proxy;
    const { logger } = output;
    announceProxy(proxy, logger);
    const health = watchBackends(proxy, logger);
    const inFlight = new InFlightRequests();
    const proxyHandler = createRoutedProxy(routes, { health, inFlight, rewritePath, timeouts, logger });
    // A latência por fora do limite de requisições: é a do caminho até o frevo, e um 429 também a percorre.
    const handle = applyChaos(proxy.limitRate(proxyHandler, logger), proxy.chaos);
    const traffic = trafficSettingsFor(output, RESPONSE_ORIGIN.PROXY);
    return {
        // Por fora do limite de requisições: um 429 também é tráfego.
        handle: recordTraffic(handle, traffic),
        refuse: recordRefusals(markRefusalsAsProxy(RESPOND_TO_REFUSAL), traffic),
        backends: new BackendBoard(health, inFlight, routes),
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
function describeRoute({ prefix, backends, strategy, rewriteTo }: ProxyRoute): string {
    const origin = prefix === ROOT_PREFIX ? "Encaminhando" : `Encaminhando ${prefix}`;
    const addresses = backends.map((backend) => `http://${serializeAuthority(backend)}`);
    const rewrite = rewriteTo === undefined ? "" : `, como ${rewriteTo}`;
    return `${origin} para ${addresses.join(", ")}${rewrite} (${strategy})`;
}

// Um aviso, e não uma informação: o chaos esquecido ligado parece um problema do backend.
function warnAboutChaos(chaos: ChaosSettings, logger: Logger): void {
    if (chaos === NO_CHAOS) {
        return;
    }
    const { latency, faults } = chaos;
    const parameters = { ...latency, ...faults };
    logger.warn(`Chaos ligado, com problemas provocados pelo frevo: ${describeParameters(parameters)}`, parameters);
}

// "latencyMs=300 jitterMs=200 error=10 drop=5 cut=5"
function describeParameters(parameters: Readonly<Record<string, number>>): string {
    return Object.entries(parameters).map(([name, value]) => `${name}=${value}`).join(" ");
}

// O erro mais comum da partida é outro programa, ou outro frevo, na porta; os demais mostram a causa do sistema.
function describeListenFailure(error: NodeJS.ErrnoException, port: number): string {
    const cause = error.code === PORT_IN_USE_CODE ? "ela já está em uso" : error.message;
    return `O frevo não conseguiu abrir a porta ${port}: ${cause}. Escolha outra com --port`;
}

function exitWithInformation(information: string): never {
    console.log(information);
    process.exit(SUCCESS_EXIT_CODE);
}

function exitWithError(message: string): never {
    console.error(message);
    process.exit(FAILURE_EXIT_CODE);
}
