import { TUNNEL_CLOSER, type Localized, type TunnelCloser, type TunnelTotals } from "@frevo/events";

// As partes da linha de acesso, que a montam conforme o que a troca teve.
export interface AccessLogPhrases {
    duration(durationMs: number): string;
    tunnel(totals: TunnelTotals): string;
    servedBy(backend: string): string;
    simulatedLatency(latencyMs: number): string;
    simulatedFault(fault: string): string;
}

const CLOSERS: Localized<Readonly<Record<TunnelCloser, string>>> = {
    "pt-BR": { [TUNNEL_CLOSER.CLIENT]: "cliente", [TUNNEL_CLOSER.BACKEND]: "backend" },
    en: { [TUNNEL_CLOSER.CLIENT]: "client", [TUNNEL_CLOSER.BACKEND]: "backend" },
    es: { [TUNNEL_CLOSER.CLIENT]: "cliente", [TUNNEL_CLOSER.BACKEND]: "backend" },
};

export const ACCESS_LOG_PHRASES: Localized<AccessLogPhrases> = {
    "pt-BR": {
        duration: (durationMs) => `em ${durationMs} ms`,
        tunnel: ({ bytesToBackend, bytesToClient, closedBy }) =>
            `túnel com ${bytesToBackend} B ao backend e ${bytesToClient} B ao cliente, fechado pelo ${CLOSERS["pt-BR"][closedBy]}`,
        servedBy: (backend) => `por ${backend}`,
        simulatedLatency: (latencyMs) => `com ${latencyMs} ms de latência simulada`,
        simulatedFault: (fault) => `falha simulada (${fault})`,
    },
    en: {
        duration: (durationMs) => `in ${durationMs} ms`,
        tunnel: ({ bytesToBackend, bytesToClient, closedBy }) =>
            `tunnel with ${bytesToBackend} B to the backend and ${bytesToClient} B to the client, closed by the ${CLOSERS.en[closedBy]}`,
        servedBy: (backend) => `from ${backend}`,
        simulatedLatency: (latencyMs) => `with ${latencyMs} ms of simulated latency`,
        simulatedFault: (fault) => `simulated fault (${fault})`,
    },
    es: {
        duration: (durationMs) => `en ${durationMs} ms`,
        tunnel: ({ bytesToBackend, bytesToClient, closedBy }) =>
            `túnel con ${bytesToBackend} B al backend y ${bytesToClient} B al cliente, cerrado por el ${CLOSERS.es[closedBy]}`,
        servedBy: (backend) => `de ${backend}`,
        simulatedLatency: (latencyMs) => `con ${latencyMs} ms de latencia simulada`,
        simulatedFault: (fault) => `fallo simulado (${fault})`,
    },
};

export const TRAFFIC_MESSAGES = {
    requestFailed: {
        "pt-BR": "Falha ao atender a requisição",
        en: "Failed to handle the request",
        es: "Fallo al atender la petición",
    },
    recordingFailed: {
        "pt-BR": "Falha ao registrar o tráfego",
        en: "Failed to record the traffic",
        es: "Fallo al registrar el tráfico",
    },
    replayFailed: {
        "pt-BR": "Falha ao repetir a requisição",
        en: "Failed to replay the request",
        es: "Fallo al repetir la petición",
    },
};
