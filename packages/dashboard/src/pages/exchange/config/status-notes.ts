import { COMPLETION, type ExchangeEvent, type ResponseOrigin } from "@frevo/events";

import type { Locale } from "../../../shared/i18n";
import { STATUS_CLASS, statusClassOf, type StatusClass } from "../../../shared/lib";
import { EXCHANGE_MESSAGES } from "../i18n";

// O que o código sozinho não diz: que a resposta parou no meio, mesmo num 200, ou que ela não veio do seu código.
export function statusNoteOf({ response, outcome }: ExchangeEvent, locale: Locale): string | undefined {
    const { completions, statusNotes } = EXCHANGE_MESSAGES[locale];
    if (outcome !== undefined && outcome.completion !== COMPLETION.COMPLETE) return completions[outcome.completion];
    const notesByOrigin: Readonly<Partial<Record<ResponseOrigin, string>>> = statusNotes;
    return notesByOrigin[response.origin];
}

// O 200 já tinha saído quando o corpo parou no meio: a troca falhou, e o selo não pode dizer que deu certo.
export function statusAppearanceOf({ response, outcome }: ExchangeEvent): StatusClass {
    return outcome?.completion === COMPLETION.INTERRUPTED ? STATUS_CLASS.SERVER_ERROR : statusClassOf(response.status);
}
