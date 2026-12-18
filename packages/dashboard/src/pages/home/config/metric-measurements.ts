import type { ComponentType } from "react";

import { ErrorTotal, FirstByteLatency, OpenNow, RequestRate, type MeasurementProps } from "../ui/Measurements";
import { METRIC, type MetricName } from "./metrics";

export interface MetricColumn {
    name: MetricName;
    Measurement: ComponentType<MeasurementProps>;
}

// As colunas do resumo, na ordem em que aparecem.
export const METRIC_COLUMNS: readonly MetricColumn[] = [
    { name: METRIC.REQUEST_RATE, Measurement: RequestRate },
    { name: METRIC.FIRST_BYTE_LATENCY, Measurement: FirstByteLatency },
    { name: METRIC.ERRORS, Measurement: ErrorTotal },
    { name: METRIC.OPEN_NOW, Measurement: OpenNow },
];
