import type { MetricsSample, ResponseOrigin } from "@frevo/events";

import { formatNumber, pluralize } from "../../../shared/lib";
import { countAllErrors, originsWithErrors } from "../lib/metric-numbers";

export interface MeasurementProps {
    metrics: MetricsSample;
}

const ORIGIN_LABEL: Record<ResponseOrigin, string> = {
    backend: "Backend",
    proxy: "Proxy",
    application: "Aplicação",
    connection: "Conexão",
};

const CONNECTION_FORMS = { one: "conexão", other: "conexões" };
// Sem medida: antes do primeiro snapshot ou, na latência, sem nenhuma troca terminada no último minuto.
export const NO_MEASUREMENT = "—";

export function RequestRate({ metrics }: Readonly<MeasurementProps>) {
    return <Amount>{`${formatNumber(metrics.requestsPerSecond)}/s`}</Amount>;
}

export function FirstByteLatency({ metrics }: Readonly<MeasurementProps>) {
    if (metrics.latencyMs === undefined) return <Amount>{NO_MEASUREMENT}</Amount>;
    return (
        <div className="flex items-baseline gap-4">
            <Quantity amount={formatNumber(metrics.latencyMs.p50)} unit="ms p50" />{" "}
            <Quantity amount={formatNumber(metrics.latencyMs.p95)} unit="ms p95" />
        </div>
    );
}

export function ErrorTotal({ metrics }: Readonly<MeasurementProps>) {
    const items = originsWithErrors(metrics.errors).map(({ origin, count }) => `${ORIGIN_LABEL[origin]}: ${count}`);
    return (
        <>
            <Amount>{formatNumber(countAllErrors(metrics.errors))}</Amount>
            <Breakdown items={items} />
        </>
    );
}

export function OpenNow({ metrics }: Readonly<MeasurementProps>) {
    const { openConnections, openStreams, openTunnels } = metrics;
    return (
        <>
            <Quantity amount={formatNumber(openConnections)} unit={pluralize(openConnections, CONNECTION_FORMS)} />
            <Breakdown items={[`Streams: ${openStreams}`, `Túneis: ${openTunnels}`]} />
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
