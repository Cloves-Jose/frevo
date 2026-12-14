import { ORIGIN_FILTER, STATUS_FILTER } from "../model/exchange-filters";

export interface FilterOption {
    value: string;
    label: string;
}

export const STATUS_OPTIONS: readonly FilterOption[] = [
    { value: STATUS_FILTER.SUCCESS, label: "2xx" },
    { value: STATUS_FILTER.REDIRECTION, label: "3xx" },
    { value: STATUS_FILTER.CLIENT_ERROR, label: "4xx" },
    { value: STATUS_FILTER.SERVER_ERROR, label: "5xx" },
    { value: STATUS_FILTER.FAILED, label: "Com falha" },
];

export const ORIGIN_OPTIONS: readonly FilterOption[] = [
    { value: ORIGIN_FILTER.YOUR_CODE, label: "Seu código" },
    { value: ORIGIN_FILTER.PROXY, label: "Proxy" },
    { value: ORIGIN_FILTER.CONNECTION, label: "Conexão" },
];

// Métodos e backends se mostram como são: a opção é o próprio valor.
export function optionsOf(values: readonly string[]): readonly FilterOption[] {
    return values.map((value) => ({ value, label: value }));
}
