import type { ExchangeEvent } from "./exchange.js";

// Os caminhos que o servidor do dashboard atende e que o painel chama.
export const DASHBOARD_PATH = {
    SNAPSHOT: "/api/snapshot",
    EVENTS: "/api/events",
    TRAFFIC_EXPORT: "/api/traffic.jsonl",
} as const;

// O nome de cada tipo de evento no stream (o campo "event" do SSE). Os de backends e de métricas chegam depois.
export const STREAM_EVENT = {
    EXCHANGE: "exchange",
} as const;

export type StreamEventName = (typeof STREAM_EVENT)[keyof typeof STREAM_EVENT];

// O EventSource só envia o Last-Event-ID ao reconectar. Na primeira conexão, o painel diz por este parâmetro de onde
// continuar depois do snapshot, para não perder o que aconteceu entre as duas chamadas.
export const SINCE_PARAM = "since";

// O que o painel recebe ao abrir: as trocas recentes (o estado mais novo de cada uma, na ordem em que chegaram) e a
// posição do último evento, de onde o stream continua.
export interface TrafficSnapshot {
    exchanges: readonly ExchangeEvent[];
    lastEventId: string;
}
