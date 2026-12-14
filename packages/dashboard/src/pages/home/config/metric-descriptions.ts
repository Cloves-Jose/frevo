import type { ComponentType } from "react";

import { ErrorTotal, FirstByteLatency, OpenNow, RequestRate, type MeasurementProps } from "../ui/Measurements";

export interface MetricDescription {
    label: string;
    explanation: string;
    Measurement: ComponentType<MeasurementProps>;
}

// As colunas do resumo, na ordem em que aparecem.
export const METRIC_DESCRIPTIONS: readonly MetricDescription[] = [
    {
        label: "Requisições por segundo",
        explanation: "A média de requisições que terminaram a cada segundo no último minuto.",
        Measurement: RequestRate,
    },
    {
        label: "Tempo até o primeiro byte",
        explanation:
            "Do fim da leitura da requisição ao primeiro byte da resposta, no último minuto. Metade das trocas foi mais rápida que o p50, e só 5% foram mais lentas que o p95.",
        Measurement: FirstByteLatency,
    },
    {
        label: "Erros 4xx e 5xx, por quem gerou",
        explanation:
            "Respostas 4xx e 5xx do último minuto, separadas por quem as gerou: o backend, as rotas da aplicação, o proxy ou a conexão.",
        Measurement: ErrorTotal,
    },
    {
        label: "Abertos agora",
        explanation:
            "Conexões de clientes com o frevo neste momento, sem contar as do painel, e quantas respostas em stream e túneis de WebSocket estão em andamento.",
        Measurement: OpenNow,
    },
];
