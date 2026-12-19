import type { SimulatedFault } from "./exchange.js";

// O frevo atende as rotas da própria aplicação, ou encaminha a backends.
export const FREVO_MODE = {
    APPLICATION: "application",
    PROXY: "proxy",
} as const;

export type FrevoMode = (typeof FREVO_MODE)[keyof typeof FREVO_MODE];

// O da cabeça é fixo; o do corpo vem do maxBody do frevo.config.ts.
export interface SizeLimits {
    requestHeadBytes: number;
    requestBodyBytes: number;
}

// Com "10/s": cabem 10 requisições de uma vez, e elas voltam a 10 por segundo.
export interface RateLimitConfiguration {
    capacity: number;
    refillPerSecond: number;
}

// Cada requisição espera a latência, com uma variação de até jitterMs para mais ou para menos; e cada resposta do backend
// tem a chance, em porcentagem, de sofrer uma das falhas.
export interface ChaosConfiguration {
    latency?: { latencyMs: number; jitterMs: number };
    faults?: Readonly<Partial<Record<SimulatedFault, number>>>;
}

// Os backends que atendem um começo de caminho; "/" recebe o que as outras rotas não atendem.
export interface RouteConfiguration {
    prefix: string;
    backends: readonly string[];
    strategy: string;
    // O que o backend recebe no lugar do prefixo; ausente quando o caminho segue como o cliente pediu.
    rewriteTo?: string;
}

export interface ProxyConfiguration {
    // Cada backend uma vez, mesmo que atenda várias rotas.
    backends: readonly string[];
    // Na ordem em que foram declaradas; vale a de prefixo mais longo que atenda o caminho.
    routes: readonly RouteConfiguration[];
    // Ausente quando o caminho segue como o cliente pediu.
    strippedPrefix?: string;
    // Ausente quando não há limite.
    rateLimit?: RateLimitConfiguration;
    timeouts: { connectMs: number; responseMs: number };
    // Se uma conexão com o backend serve a mais de uma requisição.
    reuseConnections: boolean;
    // Vazio quando o chaos está desligado.
    chaos: ChaosConfiguration;
}

// A configuração ativa, só para leitura: o que a linha de comando e o frevo.config.ts escolheram, com os padrões no resto.
export interface DashboardConfiguration {
    mode: FrevoMode;
    limits: SizeLimits;
    // Os métodos que o frevo aceita (os outros recebem 501): o painel filtra por eles sem repetir a lista.
    methods: readonly string[];
    // Só no modo proxy.
    proxy?: ProxyConfiguration;
}
