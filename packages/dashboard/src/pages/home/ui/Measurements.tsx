import type { MetricsSample } from "@frevo/events";

import { useLocale, useMessages } from "../../../shared/i18n";
import { formatNumber } from "../../../shared/lib";
import { HOME_MESSAGES } from "../i18n";
import { countAllErrors, describeLatency, originsWithErrors, type Measure } from "../lib/metric-numbers";

export interface MeasurementProps {
    metrics: MetricsSample;
}

// Sem medida: antes do primeiro snapshot ou, na latência, sem nenhuma troca terminada no último minuto.
export const NO_MEASUREMENT = "—";

export function RequestRate({ metrics }: Readonly<MeasurementProps>) {
    return <Amount>{`${formatNumber(metrics.requestsPerSecond, useLocale())}/s`}</Amount>;
}

export function FirstByteLatency({ metrics }: Readonly<MeasurementProps>) {
    const locale = useLocale();
    if (metrics.latencyMs === undefined) return <Amount>{NO_MEASUREMENT}</Amount>;
    return (
        <div className="flex items-baseline gap-4">
            <Percentile name="p50" latency={describeLatency(metrics.latencyMs.p50, locale)} />{" "}
            <Percentile name="p95" latency={describeLatency(metrics.latencyMs.p95, locale)} />
        </div>
    );
}

function Percentile({ name, latency }: Readonly<{ name: string; latency: Measure }>) {
    return <Quantity amount={latency.amount} unit={`${latency.unit} ${name}`} />;
}

export function ErrorTotal({ metrics }: Readonly<MeasurementProps>) {
    const { errorOrigins } = useMessages(HOME_MESSAGES);
    const items = originsWithErrors(metrics.errors).map(({ origin, count }) => `${errorOrigins[origin]}: ${count}`);
    return (
        <>
            <Amount>{formatNumber(countAllErrors(metrics.errors), useLocale())}</Amount>
            <Breakdown items={items} />
        </>
    );
}

export function OpenNow({ metrics }: Readonly<MeasurementProps>) {
    const messages = useMessages(HOME_MESSAGES);
    const { openConnections, openStreams, openTunnels } = metrics;
    return (
        <>
            <Quantity amount={formatNumber(openConnections, useLocale())} unit={messages.connections(openConnections)} />
            <Breakdown items={[`${messages.streams}: ${openStreams}`, `${messages.tunnels}: ${openTunnels}`]} />
        </>
    );
}

export function Amount({ children }: Readonly<{ children: string }>) {
    return <span className="text-display text-ink tabular-nums">{children}</span>;
}

// O espaço entre o número e a unidade fica no texto, para o leitor de tela ler "18 ms", e não "18ms".
function Quantity({ amount, unit }: Readonly<{ amount: string; unit: string }>) {
    return (
        <span className="inline-flex items-baseline gap-1">
            <Amount>{amount}</Amount>{" "}
            <span className="text-body-sm text-ink-muted">{unit}</span>
        </span>
    );
}

function Breakdown({ items }: Readonly<{ items: readonly string[] }>) {
    if (items.length === 0) return null;
    return (
        <ul className="flex gap-4 text-label text-ink">
            {items.map((item) => (
                <li key={item}>{item}</li>
            ))}
        </ul>
    );
}
