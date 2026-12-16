import { FAILED_HOP, PROXY_ERROR, type ExchangeErrorType, type ExchangeEvent, type ProxyConfiguration } from "@frevo/events";

import { formatDuration } from "../../../shared/lib";

type Timeouts = ProxyConfiguration["timeouts"];
type NoteWriter = (timeouts: Timeouts) => string;

const closedByBackend: NoteWriter = ({ responseMs }) =>
    `A espera terminou porque o backend fechou a conexão, e não por timeout: o prazo de resposta é de ${formatDuration(responseMs)}.`;

// Por que o frevo parou de esperar: a primeira dúvida diante de um 502 ou de um 504 é se foi um timeout.
const NOTES_BY_TYPE: Readonly<Partial<Record<ExchangeErrorType, NoteWriter>>> = {
    [PROXY_ERROR.CONNECTION_REFUSED]: () => "O backend recusou a conexão: não foi um timeout.",
    [PROXY_ERROR.CONNECTION_TERMINATED]: closedByBackend,
    [PROXY_ERROR.HTTP_RESPONSE_INCOMPLETE]: closedByBackend,
    [PROXY_ERROR.CONNECTION_TIMEOUT]: ({ connectMs }) =>
        `O frevo desistiu no prazo de conexão, de ${formatDuration(connectMs)}.`,
    [PROXY_ERROR.HTTP_RESPONSE_TIMEOUT]: ({ responseMs }) =>
        `O frevo desistiu no prazo de resposta, de ${formatDuration(responseMs)}. O --timeout muda esse prazo.`,
};

// O prazo de resposta vai só até a cabeça: depois dela, o corpo não tem prazo nenhum.
const BODY_CUT_NOTE = "O backend fechou a conexão no meio do corpo: não foi um timeout.";

const SIMULATED_NOTE = "A falha foi simulada depois de o backend responder: os tempos dele são os verdadeiros.";

// Só quando o frevo chegou a procurar um backend: o 503 leva o tipo de uma falha antiga, de outra troca.
export function failureNoteOf({ attempts, error, chaos }: ExchangeEvent, timeouts: Timeouts | undefined): string | undefined {
    if (chaos?.fault !== undefined) return SIMULATED_NOTE;
    if (attempts.length === 0 || error === undefined || timeouts === undefined) return undefined;
    if (error.hop === FAILED_HOP.RESPONSE_BODY) return BODY_CUT_NOTE;
    return NOTES_BY_TYPE[error.type]?.(timeouts);
}
