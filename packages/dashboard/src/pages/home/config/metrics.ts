// As colunas do resumo, pelo nome: cada uma tem o texto no i18n e a medida no metric-measurements.
export const METRIC = {
    REQUEST_RATE: "request-rate",
    FIRST_BYTE_LATENCY: "first-byte-latency",
    ERRORS: "errors",
    OPEN_NOW: "open-now",
} as const;

export type MetricName = (typeof METRIC)[keyof typeof METRIC];
