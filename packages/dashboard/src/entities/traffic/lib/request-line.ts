import type { ExchangeEvent } from "@frevo/events";

const EMPTY_REQUEST = "(requisição vazia)";

// O que identifica a requisição: o método e o alvo ou, numa recusa da conexão, a primeira linha como chegou.
export function requestLineOf(exchange: ExchangeEvent): string {
    if (exchange.request !== undefined) return `${exchange.request.method} ${exchange.request.target}`;
    return receivedLineOf(exchange);
}

// O alvo como o cliente pediu ou, numa recusa da conexão, que não chegou a separar o alvo, a primeira linha inteira.
export function requestTargetOf(exchange: ExchangeEvent): string {
    return exchange.request?.target ?? receivedLineOf(exchange);
}

// Um cliente que abriu a conexão e parou no meio pode não ter enviado nem a primeira linha.
function receivedLineOf({ received }: ExchangeEvent): string {
    return received?.firstLine || EMPTY_REQUEST;
}
