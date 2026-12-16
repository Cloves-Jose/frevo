import { RESPONSE_ORIGIN, type DashboardConfiguration } from "@frevo/events";
import { applyChaos } from "./chaos/apply-chaos.js";
import { NO_CHAOS, type ChaosSettings } from "./chaos/chaos-settings.js";
import { parseCommandLine, type CommandLine, type ProxyOptions } from "./cli.js";
import { describeApplicationConfiguration, describeProxyConfiguration } from "./configuration.js";
import { NO_BACKENDS, type BackendSource } from "./dashboard/dashboard-sources.js";
import { DEFAULT_DASHBOARD_SETTINGS, startDashboard } from "./dashboard/dashboard-server.js";
import { TrafficHub } from "./dashboard/traffic-hub.js";
import { TrafficMetrics } from "./dashboard/traffic-metrics.js";
import type { RequestHandler } from "./http/handler.js";
import { RESPOND_TO_REFUSAL, type RefusalHandler } from "./http/refusal.js";
import { serializeAuthority, type BackendAddress } from "./proxy/backend-address.js";
import { BackendBoard } from "./proxy/backend-board.js";
import { DEFAULT_BACKEND_TIMEOUTS } from "./proxy/backend-exchange.js";
import { BackendHealth } from "./proxy/backend-health.js";
import { DEFAULT_PROBE_SETTINGS, HealthProbes } from "./proxy/health-probe.js";
import { createLoadBalancer } from "./proxy/load-balancer.js";
import { createProxyHandler } from "./proxy/proxy-handler.js";
import { markRefusalsAsProxy } from "./proxy/proxy-status.js";
import { route } from "./router.js";
import { createHttpServer, trackOpenConnections } from "./server.js";
import { SYSTEM_WALL_CLOCK } from "./shared/clock.js";
import { createLogger, type Logger } from "./shared/logger.js";
import { SHUTDOWN_DEADLINE_MS, shutDownOnSignals } from "./shutdown.js";
import { recordRefusals } from "./traffic/refusal-recording.js";
import { recordTraffic } from "./traffic/traffic-recording.js";
import { AccessLog } from "./traffic/access-log.js";
import { recordToAll, trafficSettingsFor, type TrafficOutput } from "./traffic/traffic-settings.js";

const PORT = 8080;
const FAILURE_EXIT_CODE = 1;
const FIRST_USER_ARGUMENT = 2;

// O que muda entre os dois modos: quem atende, como a conexão responde às próprias recusas, de onde vêm os backends e
// a configuração que o painel mostra.
interface ServingMode {
    handle: RequestHandler;
    refuse: RefusalHandler;
    backends: BackendSource;
    configuration: DashboardConfiguration;
}

const commandLine = parseCommandLine(process.argv.slice(FIRST_USER_ARGUMENT));
if (!commandLine.ok) {
    exitWithError(commandLine.error);
}
const logger = createLogger(commandLine.value.log);

// O dashboard acompanha o tráfego dos dois modos: o hub guarda as trocas, e as métricas as contam; o log de acesso
// escreve uma linha por troca.
const traffic = new TrafficHub();
const metrics = new TrafficMetrics();
const mode = chooseMode(commandLine.value, { recorder: recordToAll([traffic, metrics, new AccessLog(logger)]), logger });
const server = createHttpServer(mode.handle, { refuse: mode.refuse, logger });
const openConnections = trackOpenConnections(server);
server.listen(PORT, () => logger.info(`Ouvindo na porta ${PORT}`, { port: PORT }));
const dashboard = startDashboard(
    { traffic, metrics, backends: mode.backends, openConnections, configuration: mode.configuration, wallClock: SYSTEM_WALL_CLOCK },
    { ...DEFAULT_DASHBOARD_SETTINGS, logger },
);
shutDownOnSignals({ server, dashboard, deadlineMs: SHUTDOWN_DEADLINE_MS, logger });

// Com backends, o frevo é um reverse proxy que distribui as requisições entre eles; sem, atende as rotas da própria aplicação.
function chooseMode({ proxy }: CommandLine, output: TrafficOutput): ServingMode {
    return proxy === undefined ? serveApplication(output) : serveProxy(proxy, output);
}

// As respostas e as recusas registradas com as mesmas configurações: os ids das trocas vêm de uma sequência só.
function serveApplication(output: TrafficOutput): ServingMode {
    const traffic = trafficSettingsFor(output, RESPONSE_ORIGIN.APPLICATION);
    return {
        handle: recordTraffic(route, traffic),
        refuse: recordRefusals(RESPOND_TO_REFUSAL, traffic),
        backends: NO_BACKENDS,
        configuration: describeApplicationConfiguration(),
    };
}

function serveProxy(proxy: ProxyOptions, output: TrafficOutput): ServingMode {
    output.logger.info(`Encaminhando para ${proxy.backends.map(describeBackend).join(", ")} (${proxy.strategy})`, { strategy: proxy.strategy });
    warnAboutChaos(proxy.chaos, output.logger);
    const health = new BackendHealth(proxy.backends, { wallClock: SYSTEM_WALL_CLOCK, logger: output.logger });
    // Roda enquanto o processo viver, inclusive no encerramento: as requisições em andamento ainda precisam de um backend.
    new HealthProbes(health, DEFAULT_PROBE_SETTINGS).start();
    const balancer = createLoadBalancer(proxy.strategy, health);
    const timeouts = { ...DEFAULT_BACKEND_TIMEOUTS, responseMs: proxy.responseTimeoutMs };
    const proxyHandler = createProxyHandler({ balancer, health, rewritePath: proxy.rewritePath, timeouts, logger: output.logger });
    // A latência por fora do limite de requisições: é a do caminho até o frevo, e um 429 também a percorre.
    const handle = applyChaos(proxy.limitRate(proxyHandler, output.logger), proxy.chaos);
    const traffic = trafficSettingsFor(output, RESPONSE_ORIGIN.PROXY);
    return {
        // Por fora do limite de requisições: um 429 também é tráfego.
        handle: recordTraffic(handle, traffic),
        refuse: recordRefusals(markRefusalsAsProxy(RESPOND_TO_REFUSAL), traffic),
        backends: new BackendBoard(health, balancer),
        configuration: describeProxyConfiguration(proxy),
    };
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

function describeBackend(backend: BackendAddress): string {
    return `http://${serializeAuthority(backend)}`;
}

function exitWithError(message: string): never {
    console.error(message);
    process.exit(FAILURE_EXIT_CODE);
}
