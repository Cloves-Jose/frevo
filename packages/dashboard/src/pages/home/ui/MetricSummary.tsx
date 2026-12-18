import type { MetricsSample } from "@frevo/events";

import { selectMetrics, useTrafficSelector } from "../../../entities/traffic";
import { useMessages } from "../../../shared/i18n";
import { METRIC_COLUMNS, type MetricColumn } from "../config/metric-measurements";
import { HOME_MESSAGES } from "../i18n";
import { Amount, NO_MEASUREMENT } from "./Measurements";
import { MetricValue } from "./MetricValue";

const PANEL_CLASSES = "grid w-full grid-cols-4 divide-x rounded-lg border bg-surface py-4";

// O último minuto do tráfego, que chega pronto do servidor no evento metrics, a cada segundo.
export function MetricSummary() {
    const messages = useMessages(HOME_MESSAGES);
    const metrics = useTrafficSelector(selectMetrics);
    return (
        <dl className={PANEL_CLASSES}>
            {METRIC_COLUMNS.map(({ name, Measurement }) => (
                <MetricValue key={name} text={messages.metrics[name]}>
                    <MeasurementOf Measurement={Measurement} metrics={metrics} />
                </MetricValue>
            ))}
        </dl>
    );
}

interface MeasurementOfProps {
    Measurement: MetricColumn["Measurement"];
    metrics: MetricsSample | undefined;
}

// Antes do primeiro snapshot não há número: um traço, e não um zero, que seria uma medida.
function MeasurementOf({ Measurement, metrics }: Readonly<MeasurementOfProps>) {
    if (metrics === undefined) return <Amount>{NO_MEASUREMENT}</Amount>;
    return <Measurement metrics={metrics} />;
}
