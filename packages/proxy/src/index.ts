import { RESPONSE_ORIGIN, type DashboardConfiguration } from "@frevo/events";
import { parseCommandLine, type CommandLine, type ProxyOptions } from "./cli.js";
import { describeApplicationConfiguration, describeProxyConfiguration } from "./configuration.js";
import { NO_BACKENDS, type BackendSource } from "./dashboard/dashboard-sources.js";
import { startDashboard } from "./dashboard/dashboard-server.js";
import { TrafficHub } from "./dashboard/traffic-hub.js";
import { TrafficMetrics } from "./dashboard/traffic-metrics.js";
import type { RequestHandler } from "./http/handler.js";
import { serializeAuthority, type BackendAddress } from "./proxy/backend-address.js";
import { BackendBoard } from "./proxy/backend-board.js";
import { DEFAULT_BACKEND_TIMEOUTS } from "./proxy/backend-exchange.js";
import { BackendHealth } from "./proxy/backend-health.js";
import { DEFAULT_PROBE_SETTINGS, HealthProbes } from "./proxy/health-probe.js";
import { createLoadBalancer } from "./proxy/load-balancer.js";
import { createProxyHandler } from "./proxy/proxy-handler.js";
import { route } from "./router.js";
import { createHttpServer, trackOpenConnections } from "./server.js";
import { SYSTEM_WALL_CLOCK } from "./shared/clock.js";
import { recordTraffic } from "./traffic/traffic-recording.js";
import { recordToAll, trafficSettingsFor, type TrafficRecorder } from "./traffic/traffic-settings.js";

const PORT = 8080;
const FAILURE_EXIT_CODE = 1;
const FIRST_USER_ARGUMENT = 2;

// O que muda entre os dois modos: quem atende, de onde vêm os backends e a configuração que o painel mostra.
interface ServingMode {
    handle: RequestHandler;
    backends: BackendSource;
    configuration: DashboardConfiguration;
}

const commandLine = parseCommandLine(process.argv.slice(FIRST_USER_ARGUMENT));
if (!commandLine.ok) {
    exitWithError(commandLine.error);
}

// O dashboard acompanha o tráfego dos dois modos: o hub guarda as trocas, e as métricas as contam.
const traffic = new TrafficHub();
const metrics = new TrafficMetrics();
const mode = chooseMode(commandLine.value, recordToAll([traffic, metrics]));
const server = createHttpServer(mode.handle);
const openConnections = trackOpenConnections(server);
server.listen(PORT, () => console.log(`Ouvindo na porta ${PORT}`));
startDashboard({ traffic, metrics, backends: mode.backends, openConnections, configuration: mode.configuration, wallClock: SYSTEM_WALL_CLOCK });

// Com backends, o frevo é um reverse proxy que distribui as requisições entre eles; sem, atende as rotas da própria aplicação.
function chooseMode({ proxy }: CommandLine, recorder: TrafficRecorder): ServingMode {
    return proxy === undefined ? serveApplication(recorder) : serveProxy(proxy, recorder);
}

function serveApplication(recorder: TrafficRecorder): ServingMode {
    const handle = recordTraffic(route, trafficSettingsFor(recorder, RESPONSE_ORIGIN.APPLICATION));
    return { handle, backends: NO_BACKENDS, configuration: describeApplicationConfiguration() };
}

function serveProxy(proxy: ProxyOptions, recorder: TrafficRecorder): ServingMode {
    console.log(`Encaminhando para ${proxy.backends.map(describeBackend).join(", ")} (${proxy.strategy})`);
    const health = new BackendHealth(proxy.backends);
    // Roda enquanto o processo viver: o frevo não tem, por enquanto, um encerramento ordenado que a pare.
    new HealthProbes(health, DEFAULT_PROBE_SETTINGS).start();
    const balancer = createLoadBalancer(proxy.strategy, health);
    const timeouts = { ...DEFAULT_BACKEND_TIMEOUTS, responseMs: proxy.responseTimeoutMs };
    const handle = proxy.limitRate(createProxyHandler({ balancer, health, rewritePath: proxy.rewritePath, timeouts }));
    // Por fora do limite de requisições: um 429 também é tráfego.
    const recorded = recordTraffic(handle, trafficSettingsFor(recorder, RESPONSE_ORIGIN.PROXY));
    return { handle: recorded, backends: new BackendBoard(health, balancer), configuration: describeProxyConfiguration(proxy) };
}

function describeBackend(backend: BackendAddress): string {
    return `http://${serializeAuthority(backend)}`;
}

function exitWithError(message: string): never {
    console.error(message);
    process.exit(FAILURE_EXIT_CODE);
}
