import type { ExchangeEvent } from "@frevo/events";

import { formatBytes, formatDuration, NO_VALUE } from "../../../shared/lib";

const IN_PROGRESS = "em andamento";

// A duração só existe quando a troca termina: um stream ou um WebSocket aberto ainda está em andamento.
export function formatExchangeDuration({ timings }: ExchangeEvent): string {
    if (timings.totalMs === undefined) return IN_PROGRESS;
    return formatDuration(timings.totalMs);
}

// Os bytes do corpo da resposta ou, num túnel, os dos dois sentidos; só no fim da troca.
export function formatExchangeBytes({ outcome }: ExchangeEvent): string {
    if (outcome === undefined) return NO_VALUE;
    if (outcome.tunnel !== undefined) return formatBytes(outcome.tunnel.bytesToBackend + outcome.tunnel.bytesToClient);
    return formatBytes(outcome.bodyBytes);
}
