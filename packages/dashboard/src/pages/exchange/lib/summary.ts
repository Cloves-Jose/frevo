import {
    RESPONSE_ORIGIN,
    type ClientAddress,
    type ExchangeEvent,
    type TunnelTotals,
} from "@frevo/events";

import { EXCHANGE_KIND_LABELS, formatExchangeDuration } from "../../../entities/traffic";
import type { Locale } from "../../../shared/i18n";
import { formatBytes, formatDuration, formatPreciseClockTime, NO_VALUE } from "../../../shared/lib";
import { EXCHANGE_MESSAGES, type SummaryMessages } from "../i18n";

export interface SummaryRow {
    label: string;
    value: string;
}

export function summarizeExchange(exchange: ExchangeEvent, locale: Locale): SummaryRow[] {
    return [
        ...describeIdentity(exchange, locale),
        ...describeChaos(exchange, locale),
        ...describeRequestSize(exchange, locale),
        ...describeAnswerSize(exchange, locale),
        ...describeEnding(exchange, locale),
    ];
}

function describeIdentity(exchange: ExchangeEvent, locale: Locale): SummaryRow[] {
    const messages = messagesIn(locale);
    return [
        { label: messages.time, value: formatPreciseClockTime(exchange.startedAt, locale) },
        { label: messages.duration, value: formatExchangeDuration(exchange, locale) },
        { label: messages.kind, value: EXCHANGE_KIND_LABELS[exchange.kind] },
        { label: messages.backend, value: backendOf(exchange) ?? NO_VALUE },
        { label: messages.client, value: formatClient(exchange.client) },
        { label: "X-Request-Id", value: exchange.requestId },
    ];
}

function describeChaos({ chaos }: ExchangeEvent, locale: Locale): SummaryRow[] {
    const { simulatedLatency, simulatedFault, faults } = messagesIn(locale);
    const latency = chaos?.latencyMs === undefined ? [] : [{ label: simulatedLatency, value: formatDuration(chaos.latencyMs, locale) }];
    const fault = chaos?.fault === undefined ? [] : [{ label: simulatedFault, value: faults[chaos.fault] }];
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

function describeRequestSize({ request, received }: ExchangeEvent, locale: Locale): SummaryRow[] {
    const { sentBody, receivedBytes } = messagesIn(locale);
    if (request !== undefined) return [{ label: sentBody, value: formatBytes(request.bodyBytes, locale) }];
    return [{ label: receivedBytes, value: received === undefined ? NO_VALUE : formatBytes(received.bytes, locale) }];
}

function describeAnswerSize(exchange: ExchangeEvent, locale: Locale): SummaryRow[] {
    const messages = messagesIn(locale);
    const { attempts, outcome } = exchange;
    if (outcome?.tunnel !== undefined) return describeTunnel(outcome.tunnel, locale);
    const toClient = { label: messages.toClient, value: outcome === undefined ? NO_VALUE : formatBytes(outcome.bodyBytes, locale) };
    if (attempts.length === 0) return [toClient];
    return [{ label: messages.fromBackend, value: formatBackendBytes(exchange, locale) }, toClient];
}

// O frevo repassa o corpo do backend como veio, então os bytes são os mesmos; de uma resposta que o próprio frevo
// gerou, nada veio do backend. A falha simulada descartou um corpo que ninguém mediu.
function formatBackendBytes({ outcome, response, chaos }: ExchangeEvent, locale: Locale): string {
    if (outcome === undefined || chaos?.fault !== undefined) return NO_VALUE;
    return formatBytes(response.origin === RESPONSE_ORIGIN.BACKEND ? outcome.bodyBytes : 0, locale);
}

function describeTunnel({ bytesToBackend, bytesToClient, closedBy }: TunnelTotals, locale: Locale): SummaryRow[] {
    const messages = messagesIn(locale);
    return [
        { label: messages.clientToBackend, value: formatBytes(bytesToBackend, locale) },
        { label: messages.backendToClient, value: formatBytes(bytesToClient, locale) },
        { label: messages.closedBy, value: messages.closers[closedBy] },
    ];
}

function describeEnding({ outcome }: ExchangeEvent, locale: Locale): SummaryRow[] {
    if (outcome === undefined) return [];
    return [{ label: messagesIn(locale).response, value: EXCHANGE_MESSAGES[locale].completions[outcome.completion] }];
}

function messagesIn(locale: Locale): SummaryMessages {
    return EXCHANGE_MESSAGES[locale].summary;
}
