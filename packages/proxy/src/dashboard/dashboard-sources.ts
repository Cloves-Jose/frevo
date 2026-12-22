import type { BackendStatus, DashboardConfiguration, MetricsSample, TrafficSnapshot } from "@frevo/events";
import type { WallClock } from "../shared/clock.js";
import { optionalField } from "../shared/optional-field.js";
import type { Replayer } from "../traffic/replay.js";
import type { TrafficHub } from "./traffic-hub.js";
import type { TrafficMetrics } from "./traffic-metrics.js";

// Os backends, para quem não sabe de onde vêm: no modo proxy, do balanceador e da saúde deles.
export interface BackendSource {
    listStatuses(): BackendStatus[];
    // A cada vez que um backend cai ou volta.
    watch(listener: (status: BackendStatus) => void): void;
}

// Nas rotas da aplicação, não há backends.
export const NO_BACKENDS: BackendSource = { listStatuses: () => [], watch: () => undefined };

// Tudo o que o painel lê, escolhido na partida: o dashboard não sabe se o frevo é um proxy ou atende as rotas.
export interface DashboardSources {
    traffic: TrafficHub;
    metrics: TrafficMetrics;
    backends: BackendSource;
    // Conexões de clientes abertas com o frevo, sem as do próprio painel.
    openConnections: () => number;
    configuration: DashboardConfiguration;
    wallClock: WallClock;
    // Repete uma troca recente, a pedido do painel.
    replay: Replayer;
}

export function sampleMetrics(sources: DashboardSources): MetricsSample {
    return {
        at: sources.wallClock().toISOString(),
        ...sources.metrics.summarize(),
        openConnections: sources.openConnections(),
        inFlightByBackend: Object.fromEntries(sources.backends.listStatuses().map((status) => [status.address, status.inFlight])),
    };
}

export function buildSnapshot(sources: DashboardSources): TrafficSnapshot {
    return {
        config: sources.configuration,
        backends: sources.backends.listStatuses(),
        metrics: sampleMetrics(sources),
        exchanges: sources.traffic.listExchanges(),
        ...optionalField("lastFailure", sources.traffic.findLastFailure()),
        lastEventId: String(sources.traffic.currentPosition()),
    };
}
