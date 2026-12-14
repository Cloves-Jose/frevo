import type { ExchangeError, ExchangeEvent } from "@frevo/events";

// Uma troca com uma falha que o frevo detectou: sempre com o tipo, a origem, o salto e o status.
export type FailedExchange = ExchangeEvent & { error: ExchangeError };

// A mais recente das trocas guardadas que falhou. Elas estão na ordem em que chegaram, cada uma no estado mais novo.
export function findLastFailure(exchanges: readonly ExchangeEvent[]): FailedExchange | undefined {
    return exchanges.findLast(hasFailure);
}

function hasFailure(exchange: ExchangeEvent): exchange is FailedExchange {
    return exchange.error !== undefined;
}

// O que identifica a requisição: o método e o alvo ou, numa recusa da conexão, a primeira linha como chegou.
export function requestLineOf(exchange: ExchangeEvent): string {
    if (exchange.request !== undefined) return `${exchange.request.method} ${exchange.request.target}`;
    return exchange.received?.firstLine ?? "";
}
