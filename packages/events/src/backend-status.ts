import type { ProxyErrorType } from "./proxy-error.js";

// De pé, recebendo a sua vez no rodízio, ou fora dele.
export const BACKEND_STATE = {
    UP: "up",
    DOWN: "down",
} as const;

export type BackendState = (typeof BACKEND_STATE)[keyof typeof BACKEND_STATE];

// Um backend como o painel o mostra: no snapshot, todos; no stream, um a cada vez que cai ou volta.
export interface BackendStatus {
    // Como no --target e no next-hop do Proxy-Status: host e porta.
    address: string;
    state: BackendState;
    // ISO 8601: desde quando está assim. Todos começam de pé, na partida do frevo.
    since: string;
    // Só fora do rodízio: o tipo da falha que o tirou dele, como código estável (o texto fica no catálogo do painel).
    reason?: ProxyErrorType;
    // Requisições em andamento com ele, inclusive streams e WebSockets abertos.
    inFlight: number;
    // Os prefixos das rotas que ele atende; só "/" quando não há rotas configuradas.
    routes: readonly string[];
}
