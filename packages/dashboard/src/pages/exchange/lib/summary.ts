import {
    RESPONSE_ORIGIN,
    SIMULATED_FAULT,
    TUNNEL_CLOSER,
    type ClientAddress,
    type ExchangeEvent,
    type SimulatedFault,
    type TunnelCloser,
    type TunnelTotals,
} from "@frevo/events";

import { EXCHANGE_KIND_LABELS, formatExchangeDuration } from "../../../entities/traffic";
import { formatBytes, formatDuration, formatPreciseClockTime, NO_VALUE } from "../../../shared/lib";
import { COMPLETION_LABELS } from "../config/status-notes";

export interface SummaryRow {
    label: string;
    value: string;
}

const CLOSER_LABELS: Readonly<Record<TunnelCloser, string>> = {
    [TUNNEL_CLOSER.CLIENT]: "cliente",
    [TUNNEL_CLOSER.BACKEND]: "backend",
};

const FAULT_LABELS: Readonly<Record<SimulatedFault, string>> = {
    [SIMULATED_FAULT.ERROR]: "500 no lugar da resposta",
    [SIMULATED_FAULT.DROP]: "conexão derrubada",
    [SIMULATED_FAULT.CUT]: "corpo cortado no meio",
};

export function summarizeExchange(exchange: ExchangeEvent): SummaryRow[] {
    return [
        ...describeIdentity(exchange),
        ...describeChaos(exchange),
        ...describeRequestSize(exchange),
        ...describeAnswerSize(exchange),
        ...describeEnding(exchange),
    ];
}

function describeIdentity(exchange: ExchangeEvent): SummaryRow[] {
    return [
        { label: "Hora", value: formatPreciseClockTime(exchange.startedAt) },
        { label: "Duração", value: formatExchangeDuration(exchange) },
        { label: "Tipo", value: EXCHANGE_KIND_LABELS[exchange.kind] },
        { label: "Backend", value: backendOf(exchange) ?? NO_VALUE },
        { label: "Cliente", value: formatClient(exchange.client) },
        { label: "X-Request-Id", value: exchange.requestId },
    ];
}

function describeChaos({ chaos }: ExchangeEvent): SummaryRow[] {
    const latency = chaos?.latencyMs === undefined ? [] : [{ label: "Latência simulada", value: formatDuration(chaos.latencyMs) }];
    const fault = chaos?.fault === undefined ? [] : [{ label: "Falha simulada", value: FAULT_LABELS[chaos.fault] }];
    return [...latency, ...fault];
}

// O que respondeu ou, se nenhum respondeu, o último que o frevo procurou.
export function backendOf({ backend, attempts }: ExchangeEvent): string | undefined {
    return backend ?? attempts.at(-1)?.backend;
}

const IPV6_SEPARATOR = ":";
// O Node entrega assim o cliente IPv4 de um socket que também ouve em IPv6; o X-Forwarded-For já sai sem o prefixo.
const IPV4_MAPPED_PREFIX = "::ffff:";

// RFC 3986 §3.2.2: um IPv6 vai entre colchetes, para a porta não se confundir com ele.
function formatClient({ address, port }: ClientAddress): string {
    const host = address.replace(IPV4_MAPPED_PREFIX, "");
    if (port === undefined) return host;
    return host.includes(IPV6_SEPARATOR) ? `[${host}]:${port}` : `${host}:${port}`;
}

function describeRequestSize({ request, received }: ExchangeEvent): SummaryRow[] {
    if (request !== undefined) return [{ label: "Corpo enviado", value: formatBytes(request.bodyBytes) }];
    return [{ label: "Bytes recebidos", value: received === undefined ? NO_VALUE : formatBytes(received.bytes) }];
}

function describeAnswerSize(exchange: ExchangeEvent): SummaryRow[] {
    const { attempts, outcome } = exchange;
    if (outcome?.tunnel !== undefined) return describeTunnel(outcome.tunnel);
    const toClient = { label: "Ao cliente", value: outcome === undefined ? NO_VALUE : formatBytes(outcome.bodyBytes) };
    return attempts.length === 0 ? [toClient] : [{ label: "Do backend", value: formatBackendBytes(exchange) }, toClient];
}

// O frevo repassa o corpo do backend como veio, então os bytes são os mesmos; de uma resposta que o próprio frevo
// gerou, nada veio do backend. A falha simulada descartou um corpo que ninguém mediu.
function formatBackendBytes({ outcome, response, chaos }: ExchangeEvent): string {
    if (outcome === undefined || chaos?.fault !== undefined) return NO_VALUE;
    return formatBytes(response.origin === RESPONSE_ORIGIN.BACKEND ? outcome.bodyBytes : 0);
}

function describeTunnel({ bytesToBackend, bytesToClient, closedBy }: TunnelTotals): SummaryRow[] {
    return [
        { label: "Cliente → backend", value: formatBytes(bytesToBackend) },
        { label: "Backend → cliente", value: formatBytes(bytesToClient) },
        { label: "Fechado por", value: CLOSER_LABELS[closedBy] },
    ];
}

function describeEnding({ outcome }: ExchangeEvent): SummaryRow[] {
    return outcome === undefined ? [] : [{ label: "Resposta", value: COMPLETION_LABELS[outcome.completion] }];
}
