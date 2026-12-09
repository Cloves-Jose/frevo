import { RESPONSE_ORIGIN } from "@frevo/events";
import { parseCommandLine, type CommandLine } from "./cli.js";
import { startDashboard } from "./dashboard/dashboard-server.js";
import { TrafficHub } from "./dashboard/traffic-hub.js";
import type { RequestHandler } from "./http/handler.js";
import { serializeAuthority, type BackendAddress } from "./proxy/backend-address.js";
import { DEFAULT_BACKEND_TIMEOUTS } from "./proxy/backend-exchange.js";
import { BackendHealth } from "./proxy/backend-health.js";
import { DEFAULT_PROBE_SETTINGS, HealthProbes } from "./proxy/health-probe.js";
import { createLoadBalancer } from "./proxy/load-balancer.js";
import { createProxyHandler } from "./proxy/proxy-handler.js";
import { route } from "./router.js";
import { createHttpServer } from "./server.js";
import { recordTraffic } from "./traffic/traffic-recording.js";
import { trafficSettingsFor, type TrafficRecorder } from "./traffic/traffic-settings.js";

const PORT = 8080;
const FAILURE_EXIT_CODE = 1;
const FIRST_USER_ARGUMENT = 2;

const commandLine = parseCommandLine(process.argv.slice(FIRST_USER_ARGUMENT));
if (!commandLine.ok) {
    exitWithError(commandLine.error);
}

// O dashboard acompanha o tráfego dos dois modos: o das rotas da aplicação e o do proxy.
const traffic = new TrafficHub();
const server = createHttpServer(chooseRequestHandler(commandLine.value, traffic));
server.listen(PORT, () => console.log(`Ouvindo na porta ${PORT}`));
startDashboard(traffic);

// Com backends, o frevo é um reverse proxy que distribui as requisições entre eles; sem, atende as rotas da própria aplicação.
function chooseRequestHandler({ proxy }: CommandLine, traffic: TrafficRecorder): RequestHandler {
    if (proxy === undefined) {
        return recordTraffic(route, trafficSettingsFor(traffic, RESPONSE_ORIGIN.APPLICATION));
    }

    console.log(`Encaminhando para ${proxy.backends.map(describeBackend).join(", ")} (${proxy.strategy})`);
    const health = new BackendHealth(proxy.backends);
    // Roda enquanto o processo viver: o frevo não tem, por enquanto, um encerramento ordenado que a pare.
    new HealthProbes(health, DEFAULT_PROBE_SETTINGS).start();
    const balancer = createLoadBalancer(proxy.strategy, health);
    const timeouts = { ...DEFAULT_BACKEND_TIMEOUTS, responseMs: proxy.responseTimeoutMs };
    const handle = proxy.limitRate(createProxyHandler({ balancer, health, rewritePath: proxy.rewritePath, timeouts }));
    // Por fora do limite de requisições: um 429 também é tráfego.
    return recordTraffic(handle, trafficSettingsFor(traffic, RESPONSE_ORIGIN.PROXY));
}

function describeBackend(backend: BackendAddress): string {
    return `http://${serializeAuthority(backend)}`;
}

function exitWithError(message: string): never {
    console.error(message);
    process.exit(FAILURE_EXIT_CODE);
}
