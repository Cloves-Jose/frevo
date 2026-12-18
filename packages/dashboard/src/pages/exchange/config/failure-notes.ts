import { FAILED_HOP, PROXY_ERROR, type ExchangeErrorType, type ExchangeEvent, type ProxyConfiguration } from "@frevo/events";

import type { Locale } from "../../../shared/i18n";
import { formatDuration } from "../../../shared/lib";
import { EXCHANGE_MESSAGES, type FailureNoteMessages } from "../i18n";

type Timeouts = ProxyConfiguration["timeouts"];

// Os prazos do frevo, já escritos no idioma.
type TimeoutTexts = Readonly<Record<keyof Timeouts, string>>;
type NoteWriter = (messages: FailureNoteMessages, timeouts: TimeoutTexts) => string;

const closedByBackend: NoteWriter = (messages, { responseMs }) => messages.closedByBackend(responseMs);

const NOTES_BY_TYPE: Readonly<Partial<Record<ExchangeErrorType, NoteWriter>>> = {
    [PROXY_ERROR.CONNECTION_REFUSED]: ({ refused }) => refused,
    [PROXY_ERROR.CONNECTION_TERMINATED]: closedByBackend,
    [PROXY_ERROR.HTTP_RESPONSE_INCOMPLETE]: closedByBackend,
    [PROXY_ERROR.CONNECTION_TIMEOUT]: (messages, { connectMs }) => messages.connectTimeout(connectMs),
    [PROXY_ERROR.HTTP_RESPONSE_TIMEOUT]: (messages, { responseMs }) => messages.responseTimeout(responseMs),
};

// Só quando o frevo chegou a procurar um backend: o 503 leva o tipo de uma falha antiga, de outra troca.
export function failureNoteOf(exchange: ExchangeEvent, timeouts: Timeouts | undefined, locale: Locale): string | undefined {
    const { attempts, error, chaos } = exchange;
    const { notes } = EXCHANGE_MESSAGES[locale].timeline;
    if (chaos?.fault !== undefined) return notes.simulated;
    if (attempts.length === 0 || error === undefined || timeouts === undefined) return undefined;
    // O prazo de resposta vai só até a cabeça: depois dela, o corpo não tem prazo nenhum.
    if (error.hop === FAILED_HOP.RESPONSE_BODY) return notes.bodyCut;
    return NOTES_BY_TYPE[error.type]?.(notes, describeTimeouts(timeouts, locale));
}

function describeTimeouts({ connectMs, responseMs }: Timeouts, locale: Locale): TimeoutTexts {
    return { connectMs: formatDuration(connectMs, locale), responseMs: formatDuration(responseMs, locale) };
}
