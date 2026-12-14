import { NO_FILTERS, ORIGIN_FILTER, STATUS_FILTER, type ExchangeFilters } from "./exchange-filters";

// Os filtros na URL, para sobreviverem a um recarregamento e irem junto num link: /traffic?status=5xx&q=orders.
export const FILTER_PARAM = {
    STATUS: "status",
    ORIGIN: "origin",
    METHOD: "method",
    BACKEND: "backend",
    SEARCH: "q",
} as const;

export type ChoiceParam = Exclude<(typeof FILTER_PARAM)[keyof typeof FILTER_PARAM], typeof FILTER_PARAM.SEARCH>;

// O que vale como método e como backend: o que o frevo disse no snapshot.
export interface FilterChoices {
    methods: readonly string[];
    backends: readonly string[];
}

const STATUS_FILTERS = Object.values(STATUS_FILTER);
const ORIGIN_FILTERS = Object.values(ORIGIN_FILTER);

// Um valor que o painel não conhece (um link antigo, um backend que saiu) vale como "todos", em vez de esconder tudo.
export function readFilters(params: URLSearchParams, choices: FilterChoices): ExchangeFilters {
    return {
        status: oneOf(params.get(FILTER_PARAM.STATUS), STATUS_FILTERS),
        origin: oneOf(params.get(FILTER_PARAM.ORIGIN), ORIGIN_FILTERS),
        method: oneOf(params.get(FILTER_PARAM.METHOD), choices.methods),
        backend: oneOf(params.get(FILTER_PARAM.BACKEND), choices.backends),
        search: params.get(FILTER_PARAM.SEARCH) ?? NO_FILTERS.search,
    };
}

// Os parâmetros com um filtro trocado; sem valor, o parâmetro sai da URL. Os outros parâmetros ficam como estavam.
export function withFilter(params: URLSearchParams, param: string, value: string | undefined): URLSearchParams {
    const changed = new URLSearchParams(params);
    if (value === undefined || value === "") {
        changed.delete(param);
    } else {
        changed.set(param, value);
    }
    return changed;
}

export function withoutFilters(params: URLSearchParams): URLSearchParams {
    return Object.values(FILTER_PARAM).reduce((changed, param) => withFilter(changed, param, undefined), params);
}

function oneOf<Value extends string>(value: string | null, allowed: readonly Value[]): Value | undefined {
    return allowed.find((candidate) => candidate === value);
}
