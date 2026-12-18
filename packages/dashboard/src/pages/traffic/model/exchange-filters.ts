import { RESPONSE_ORIGIN, type ExchangeEvent, type ResponseOrigin } from "@frevo/events";

import { receivedTargetOf } from "../../../entities/traffic";
import { STATUS_CLASS, statusClassOf, type StatusClass } from "../../../shared/lib";

export const STATUS_FILTER = {
    SUCCESS: "2xx",
    REDIRECTION: "3xx",
    CLIENT_ERROR: "4xx",
    SERVER_ERROR: "5xx",
    // Uma falha que o frevo detectou, como no último erro: inclusive o 200 que parou no meio do corpo.
    FAILED: "failed",
} as const;

export type StatusFilter = (typeof STATUS_FILTER)[keyof typeof STATUS_FILTER];

export const ORIGIN_FILTER = {
    // O backend ou as rotas da aplicação: a resposta veio do código de quem usa o frevo.
    YOUR_CODE: "your-code",
    PROXY: "proxy",
    CONNECTION: "connection",
} as const;

export type OriginFilter = (typeof ORIGIN_FILTER)[keyof typeof ORIGIN_FILTER];

// Cada filtro sem valor deixa passar tudo; a busca vazia também.
export interface ExchangeFilters {
    status: StatusFilter | undefined;
    origin: OriginFilter | undefined;
    method: string | undefined;
    backend: string | undefined;
    search: string;
}

export const NO_FILTERS: ExchangeFilters = { status: undefined, origin: undefined, method: undefined, backend: undefined, search: "" };

type ExchangeMatcher = (exchange: ExchangeEvent) => boolean;

function isInStatusClass(statusClass: StatusClass): ExchangeMatcher {
    return ({ response }) => statusClassOf(response.status) === statusClass;
}

const STATUS_MATCHERS: Readonly<Record<StatusFilter, ExchangeMatcher>> = {
    [STATUS_FILTER.SUCCESS]: isInStatusClass(STATUS_CLASS.SUCCESS),
    [STATUS_FILTER.REDIRECTION]: isInStatusClass(STATUS_CLASS.REDIRECTION),
    [STATUS_FILTER.CLIENT_ERROR]: isInStatusClass(STATUS_CLASS.CLIENT_ERROR),
    [STATUS_FILTER.SERVER_ERROR]: isInStatusClass(STATUS_CLASS.SERVER_ERROR),
    [STATUS_FILTER.FAILED]: ({ error }) => error !== undefined,
};

const ORIGINS_BY_FILTER: Readonly<Record<OriginFilter, ReadonlySet<ResponseOrigin>>> = {
    [ORIGIN_FILTER.YOUR_CODE]: new Set([RESPONSE_ORIGIN.BACKEND, RESPONSE_ORIGIN.APPLICATION]),
    [ORIGIN_FILTER.PROXY]: new Set([RESPONSE_ORIGIN.PROXY]),
    [ORIGIN_FILTER.CONNECTION]: new Set([RESPONSE_ORIGIN.CONNECTION]),
};

type FilterCheck = (exchange: ExchangeEvent, filters: ExchangeFilters) => boolean;

// Uma troca passa quando passa em todos: cada filtro, uma checagem.
const FILTER_CHECKS: readonly FilterCheck[] = [
    (exchange, { status }) => status === undefined || STATUS_MATCHERS[status](exchange),
    (exchange, { origin }) => origin === undefined || ORIGINS_BY_FILTER[origin].has(exchange.response.origin),
    (exchange, { method }) => method === undefined || exchange.request?.method === method,
    (exchange, { backend }) => backend === undefined || exchange.backend === backend,
    (exchange, { search }) => includesIgnoringCase(receivedTargetOf(exchange), search),
];

export function filterExchanges(exchanges: readonly ExchangeEvent[], filters: ExchangeFilters): readonly ExchangeEvent[] {
    if (!hasActiveFilter(filters)) return exchanges;
    return exchanges.filter((exchange) => FILTER_CHECKS.every((check) => check(exchange, filters)));
}

export function hasActiveFilter({ search, ...choices }: ExchangeFilters): boolean {
    return search !== "" || Object.values(choices).some((value) => value !== undefined);
}

function includesIgnoringCase(text: string, search: string): boolean {
    return text.toLowerCase().includes(search.toLowerCase());
}
