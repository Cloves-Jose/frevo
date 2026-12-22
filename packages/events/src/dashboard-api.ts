import type { BackendStatus } from "./backend-status.js";
import type { DashboardConfiguration } from "./configuration.js";
import type { ExchangeEvent, FailedExchange } from "./exchange.js";
import type { MetricsSample } from "./metrics.js";

// O primeiro segmento de todo caminho da API: o resto do servidor do dashboard é o painel.
export const DASHBOARD_API_SEGMENT = "api";

// Os caminhos que o servidor do dashboard atende e que o painel chama.
export const DASHBOARD_PATH = {
    SNAPSHOT: `/${DASHBOARD_API_SEGMENT}/snapshot`,
    EVENTS: `/${DASHBOARD_API_SEGMENT}/events`,
    TRAFFIC_EXPORT: `/${DASHBOARD_API_SEGMENT}/traffic.jsonl`,
} as const;

// O nome de cada tipo de evento no stream (o campo "event" do SSE). As trocas, os backends e a última falha têm id e
// são reenviados depois de uma queda da conexão; as métricas vão sem id, porque a próxima chega em 1 s.
export const STREAM_EVENT = {
    EXCHANGE: "exchange",
    BACKEND: "backend",
    // A troca que falhou por último, a cada falha nova: ela continua guardada depois que sai das trocas recentes.
    FAILURE: "failure",
    METRICS: "metrics",
} as const;

// POST no caminho de uma troca pede que ela seja repetida: a resposta, um 202, traz o id da troca nova.
const EXCHANGES_PATH = `/${DASHBOARD_API_SEGMENT}/exchanges`;
export const REPLAY_SEGMENT = "replay";
export const REPLAY_PATH_PATTERN = `${EXCHANGES_PATH}/:id/${REPLAY_SEGMENT}`;

export function replayPathOf(exchangeId: string): string {
    return `${EXCHANGES_PATH}/${encodeURIComponent(exchangeId)}/${REPLAY_SEGMENT}`;
}

export interface ReplayStarted {
    id: string;
}

export type StreamEventName = (typeof STREAM_EVENT)[keyof typeof STREAM_EVENT];

// O EventSource só envia o Last-Event-ID ao reconectar. Na primeira conexão, o painel diz por este parâmetro de onde
// continuar depois do snapshot, para não perder o que aconteceu entre as duas chamadas.
export const SINCE_PARAM = "since";

// Quantas trocas o servidor guarda e o painel mostra: as últimas 500 bastam para a tela de tráfego ao vivo e cabem na
// memória sem pensar nisso. O painel guarda as mesmas, para não perder nem acumular mais que o snapshot traria.
export const RETAINED_EXCHANGES = 500;

// O que o painel recebe ao abrir: a configuração, os backends, as métricas do momento, as trocas recentes (o estado
// mais novo de cada uma, na ordem em que chegaram), a última falha e a posição do último evento, de onde o stream
// continua.
export interface TrafficSnapshot {
    config: DashboardConfiguration;
    backends: readonly BackendStatus[];
    metrics: MetricsSample;
    exchanges: readonly ExchangeEvent[];
    // Ausente enquanto nenhuma troca falhou desde que o frevo começou.
    lastFailure?: FailedExchange;
    lastEventId: string;
}
