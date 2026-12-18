import type { ExchangeEvent } from "@frevo/events";

import type { Locale } from "../../../shared/i18n";
import { TRAFFIC_MESSAGES } from "../i18n";

// O que identifica a requisição: o método e o alvo ou, numa recusa da conexão, a primeira linha como chegou.
export function requestLineOf(exchange: ExchangeEvent, locale: Locale): string {
    const target = requestTargetOf(exchange, locale);
    return exchange.request === undefined ? target : `${exchange.request.method} ${target}`;
}

// Um cliente que abriu a conexão e parou no meio pode não ter enviado nem a primeira linha.
export function requestTargetOf(exchange: ExchangeEvent, locale: Locale): string {
    return receivedTargetOf(exchange) || TRAFFIC_MESSAGES[locale].emptyRequest;
}

// O alvo como o cliente pediu ou, numa recusa da conexão, que não chegou a separar o alvo, a primeira linha inteira;
// vazio se nada chegou. É o que a busca lê: o aviso de requisição vazia não é algo que o cliente enviou.
export function receivedTargetOf({ request, received }: ExchangeEvent): string {
    return request?.target ?? received?.firstLine ?? "";
}
