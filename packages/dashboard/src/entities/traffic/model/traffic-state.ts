import type {
    BackendStatus,
    DashboardConfiguration,
    ExchangeEvent,
    MetricsSample,
    TrafficSnapshot,
} from "@frevo/events";

export const CONNECTION_STATUS = {
    CONNECTING: "connecting",
    LIVE: "live",
    RECONNECTING: "reconnecting",
} as const;

export type ConnectionStatus = (typeof CONNECTION_STATUS)[keyof typeof CONNECTION_STATUS];

// O tráfego como o painel o mostra: a configuração, os backends, as métricas mais novas e as últimas trocas na ordem
// em que chegaram, cada uma no estado mais novo. A posição é a do último evento aplicado, para notar um frevo reiniciado.
export interface TrafficData {
    config: DashboardConfiguration;
    backends: readonly BackendStatus[];
    metrics: MetricsSample;
    exchanges: readonly ExchangeEvent[];
    lastPosition: number;
}

// Antes do primeiro snapshot não há tráfego a mostrar, só o estado da conexão.
export interface TrafficState {
    connection: ConnectionStatus;
    traffic?: TrafficData;
}

export const INITIAL_TRAFFIC_STATE: TrafficState = { connection: CONNECTION_STATUS.CONNECTING };

export function trafficFromSnapshot(snapshot: TrafficSnapshot): TrafficData {
    const { config, backends, metrics, exchanges, lastEventId } = snapshot;
    return { config, backends, metrics, exchanges, lastPosition: Number(lastEventId) };
}
