import type { MetricsSample } from "@frevo/events";

import { selectMetrics, useTrafficSelector } from "../../../entities/traffic";
import { METRIC_DESCRIPTIONS, type MetricDescription } from "../config/metric-descriptions";
import { Amount, NO_MEASUREMENT } from "./Measurements";
import { MetricValue } from "./MetricValue";

const PANEL_CLASSES = "grid w-full grid-cols-4 divide-x rounded-lg border bg-surface py-4";

// O último minuto do tráfego, que chega pronto do servidor no evento metrics, a cada segundo.
export function MetricSummary() {
    const metrics = useTrafficSelector(selectMetrics);
    return (
        <dl className={PANEL_CLASSES}>
            {METRIC_DESCRIPTIONS.map((description) => (
                <MetricValue key={description.label} label={description.label} explanation={description.explanation}>
                    <MeasurementOf description={description} metrics={metrics} />
                </MetricValue>
            ))}
        </dl>
    );
}

interface MeasurementOfProps {
    description: MetricDescription;
    metrics: MetricsSample | undefined;
}

// Antes do primeiro snapshot não há número: um traço, e não um zero, que seria uma medida.
function MeasurementOf({ description, metrics }: Readonly<MeasurementOfProps>) {
    if (metrics === undefined) return <Amount>{NO_MEASUREMENT}</Amount>;
    return <description.Measurement metrics={metrics} />;
}
