import type { ExchangeEvent } from "@frevo/events";

import type { Locale } from "../../../shared/i18n";
import { formatBytes, formatDuration, NO_VALUE } from "../../../shared/lib";
import { TRAFFIC_MESSAGES } from "../i18n";

// A duração só existe quando a troca termina: um stream ou um WebSocket aberto ainda está em andamento.
export function formatExchangeDuration({ timings }: ExchangeEvent, locale: Locale): string {
    return formatElapsed(timings.totalMs, locale);
}

// Quanto algo levou ou, sem o fim, que ainda não terminou.
export function formatElapsed(milliseconds: number | undefined, locale: Locale): string {
    return milliseconds === undefined ? TRAFFIC_MESSAGES[locale].inProgress : formatDuration(milliseconds, locale);
}

// Os bytes do corpo da resposta ou, num túnel, os dos dois sentidos; só no fim da troca.
export function formatExchangeBytes({ outcome }: ExchangeEvent, locale: Locale): string {
    if (outcome === undefined) return NO_VALUE;
    const { tunnel } = outcome;
    return formatBytes(tunnel === undefined ? outcome.bodyBytes : tunnel.bytesToBackend + tunnel.bytesToClient, locale);
}
