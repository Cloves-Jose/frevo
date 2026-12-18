import type { BackendState, ResponseOrigin } from "@frevo/events";
import type { ReactNode } from "react";

import type { MetricName } from "../config/metrics";

export interface MetricText {
    label: string;
    explanation: string;
}

export interface HomeMessages {
    title: string;
    subtitle: string;
    metrics: Readonly<Record<MetricName, MetricText>>;
    whatIs(metric: string): string;
    errorOrigins: Readonly<Record<ResponseOrigin, string>>;
    // A palavra depois do número: "3 conexões".
    connections(count: number): string;
    streams: string;
    tunnels: string;
    backends: {
        title: string;
        states: Readonly<Record<BackendState, string>>;
        since(time: string): string;
        routes(prefixes: string): string;
        // Sem --target, o frevo atende pelas rotas da aplicação, e não há backend a mostrar.
        noBackends(targetOption: ReactNode): ReactNode;
    };
    lastError: {
        title: string;
        noFailure: string;
        learnMore: string;
    };
    recent: {
        title: string;
        caption: string;
        noExchanges: string;
        time: string;
        request: string;
        status: string;
        kind: string;
        backend: string;
        duration: string;
        bytes: string;
    };
}
