import type { ExchangeEvent } from "@frevo/events";

// O que identifica a requisição: o método e o alvo ou, numa recusa da conexão, a primeira linha como chegou.
export function requestLineOf(exchange: ExchangeEvent): string {
    if (exchange.request !== undefined) return `${exchange.request.method} ${exchange.request.target}`;
    return exchange.received?.firstLine ?? "";
}
