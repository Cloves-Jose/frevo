import { COMPLETION, RESPONSE_ORIGIN, type Completion, type ExchangeEvent, type ResponseOrigin } from "@frevo/events";

import { STATUS_CLASS, statusClassOf, type StatusClass } from "../../../shared/lib";

const ORIGIN_NOTES: Readonly<Partial<Record<ResponseOrigin, string>>> = {
    [RESPONSE_ORIGIN.PROXY]: "gerado pelo proxy",
    [RESPONSE_ORIGIN.CONNECTION]: "recusado pelo frevo",
};

export const COMPLETION_LABELS: Readonly<Record<Completion, string>> = {
    [COMPLETION.COMPLETE]: "inteira",
    [COMPLETION.INTERRUPTED]: "interrompida",
    [COMPLETION.ABANDONED]: "abandonada pelo cliente",
};

// O que o código sozinho não diz: que a resposta parou no meio, mesmo num 200, ou que ela não veio do seu código.
export function statusNoteOf({ response, outcome }: ExchangeEvent): string | undefined {
    if (outcome !== undefined && outcome.completion !== COMPLETION.COMPLETE) return COMPLETION_LABELS[outcome.completion];
    return ORIGIN_NOTES[response.origin];
}

// O 200 já tinha saído quando o corpo parou no meio: a troca falhou, e o selo não pode dizer que deu certo.
export function statusAppearanceOf({ response, outcome }: ExchangeEvent): StatusClass {
    return outcome?.completion === COMPLETION.INTERRUPTED ? STATUS_CLASS.SERVER_ERROR : statusClassOf(response.status);
}
