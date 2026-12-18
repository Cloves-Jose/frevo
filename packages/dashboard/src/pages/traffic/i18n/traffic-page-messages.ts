import type { ExchangeColumn } from "../config/exchange-columns";
import type { ChoiceParam } from "../model/filter-params";

// Um filtro de escolha: o nome dele e a opção que deixa tudo passar.
export interface ChoiceText {
    label: string;
    all: string;
}

export interface TrafficPageMessages {
    title: string;
    subtitle: string;
    actions: { export: string; clear: string; pause: string; resume: string };
    notices: {
        reconnecting: string;
        paused(arrivedSincePause: number): string;
    };
    filters: {
        barLabel: string;
        searchLabel: string;
        searchPlaceholder: string;
        choices: Readonly<Record<ChoiceParam, ChoiceText>>;
        failed: string;
        yourCode: string;
        proxy: string;
        connection: string;
        clear: string;
        count(shown: number, total: number): string;
    };
    list: {
        label: string;
        caption: string;
        columns: Readonly<Record<ExchangeColumn, string>>;
        goToEnd: string;
    };
    tags: { proxy: string; connection: string; interrupted: string; abandoned: string };
    noTraffic: string;
    cleared: string;
    noMatch: string;
}
