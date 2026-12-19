import { CONNECTION_USE, type ExchangeEvent } from "@frevo/events";

import type { Locale } from "../../../shared/i18n";
import { EXCHANGE_MESSAGES } from "../i18n";

// Quem procura a requisição no log do backend pode achá-la duas vezes, e o motivo não está em nenhum outro lugar.
export function connectionNoteOf({ attempts }: ExchangeEvent, locale: Locale): string | undefined {
    const wasReplaced = attempts.some(({ connection }) => connection === CONNECTION_USE.REPLACED);
    return wasReplaced ? EXCHANGE_MESSAGES[locale].timeline.replacedConnection : undefined;
}
