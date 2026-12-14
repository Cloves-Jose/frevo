import type {
    BackendStatus,
    DashboardConfiguration,
    ExchangeEvent,
    FailedExchange,
    MetricsSample,
    TrafficSnapshot,
} from "@frevo/events";

export const CONNECTION_STATUS = {
    CONNECTING: "connecting",
    LIVE: "live",
    RECONNECTING: "reconnecting",
} as const;

export type ConnectionStatus = (typeof CONNECTION_STATUS)[keyof typeof CONNECTION_STATUS];

// O tráfego como o painel o mostra: a configuração, os backends, as métricas mais novas, as últimas trocas na ordem
// em que chegaram, cada uma no estado mais novo, e a última falha, como o servidor a guardou. A posição é a do último
// evento aplicado, para notar um frevo reiniciado.
export interface TrafficData {
    config: DashboardConfiguration;
    backends: readonly BackendStatus[];
    metrics: MetricsSample;
    exchanges: readonly ExchangeEvent[];
    // Ausente enquanto nenhuma troca falhou desde que o frevo começou.
    lastFailure: FailedExchange | undefined;
    lastPosition: number;
}

// Antes do primeiro snapshot não há tráfego a mostrar, só o estado da conexão.
export interface TrafficState {
    connection: ConnectionStatus;
    traffic?: TrafficData;
}

export const INITIAL_TRAFFIC_STATE: TrafficState = { connection: CONNECTION_STATUS.CONNECTING };

export function trafficFromSnapshot(snapshot: TrafficSnapshot): TrafficData {
    const { config, backends, metrics, exchanges, lastFailure, lastEventId } = snapshot;
    return { config, backends, metrics, exchanges, lastFailure, lastPosition: Number(lastEventId) };
}
