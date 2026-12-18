import type { TrafficPageMessages } from "../i18n";
import { ORIGIN_FILTER, STATUS_FILTER } from "../model/exchange-filters";

export interface FilterOption {
    value: string;
    label: string;
}

type FilterMessages = TrafficPageMessages["filters"];

export function describeStatusOptions({ failed }: FilterMessages): readonly FilterOption[] {
    return [
        { value: STATUS_FILTER.SUCCESS, label: "2xx" },
        { value: STATUS_FILTER.REDIRECTION, label: "3xx" },
        { value: STATUS_FILTER.CLIENT_ERROR, label: "4xx" },
        { value: STATUS_FILTER.SERVER_ERROR, label: "5xx" },
        { value: STATUS_FILTER.FAILED, label: failed },
    ];
}

export function describeOriginOptions({ yourCode, proxy, connection }: FilterMessages): readonly FilterOption[] {
    return [
        { value: ORIGIN_FILTER.YOUR_CODE, label: yourCode },
        { value: ORIGIN_FILTER.PROXY, label: proxy },
        { value: ORIGIN_FILTER.CONNECTION, label: connection },
    ];
}

// Métodos e backends se mostram como são: a opção é o próprio valor.
export function optionsOf(values: readonly string[]): readonly FilterOption[] {
    return values.map((value) => ({ value, label: value }));
}
