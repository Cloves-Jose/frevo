import type { ResponseOrigin } from "./exchange.js";

export interface LatencyPercentiles {
    p50: number;
    p95: number;
}

// Respostas 4xx e 5xx, separadas por quem as produziu: o backend, as rotas da aplicação, o proxy ou a conexão.
export type ErrorCounts = Readonly<Record<ResponseOrigin, number>>;

// Os números da visão geral, enviados a cada segundo. As taxas e os erros são das trocas que terminaram nos últimos
// 60 s; os números "abertos" são do momento.
export interface MetricsSample {
    // ISO 8601: quando foi medido.
    at: string;
    requestsPerSecond: number;
    // Até o primeiro byte da resposta, e não até o fim: um stream ou um WebSocket aberto por minutos distorceria o
    // total. Ausente quando nenhuma troca terminou na janela.
    latencyMs?: LatencyPercentiles;
    errors: ErrorCounts;
    // Conexões de clientes com o frevo, sem contar as do próprio painel.
    openConnections: number;
    openStreams: number;
    openTunnels: number;
    // Pelo endereço do backend; vazio fora do modo proxy.
    inFlightByBackend: Readonly<Record<string, number>>;
}
