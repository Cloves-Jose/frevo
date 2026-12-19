import {
    FREVO_ERROR,
    PROXY_ERROR,
    SIMULATED_FAULT,
    type ExchangeError,
    type ExchangeErrorType,
    type FailedExchange,
    type SimulatedFault,
} from "@frevo/events";

import type { Locale } from "../../../shared/i18n";
import { mdnStatusUrl } from "../../../shared/lib";
import { TRAFFIC_MESSAGES, type CauseText } from "../i18n";

// De quem é a falha, o que aconteceu, o que fazer, e a página do MDN que aprofunda o assunto.
export interface ErrorExplanation extends CauseExplanation {
    verdict: string;
    referenceUrl: string;
}

interface CauseExplanation extends CauseText, CauseReference {}

interface CauseReference {
    // O status cuja página explica o problema.
    referenceStatus: number;
    // A causa está no log do backend: a tela de detalhe diz com o que procurá-la.
    loggedByBackend?: true;
}

// O que não muda com o idioma em cada tipo de erro; o texto fica no i18n.
const REFERENCES_BY_TYPE: Readonly<Record<ExchangeErrorType, CauseReference>> = {
    [PROXY_ERROR.CONNECTION_REFUSED]: { referenceStatus: 502 },
    [PROXY_ERROR.CONNECTION_TERMINATED]: { referenceStatus: 502, loggedByBackend: true },
    [PROXY_ERROR.CONNECTION_TIMEOUT]: { referenceStatus: 504 },
    [PROXY_ERROR.DESTINATION_NOT_FOUND]: { referenceStatus: 404 },
    [PROXY_ERROR.DESTINATION_UNAVAILABLE]: { referenceStatus: 503 },
    [PROXY_ERROR.DNS_ERROR]: { referenceStatus: 502 },
    [PROXY_ERROR.HTTP_PROTOCOL_ERROR]: { referenceStatus: 502 },
    [PROXY_ERROR.HTTP_REQUEST_DENIED]: { referenceStatus: 429 },
    [PROXY_ERROR.HTTP_REQUEST_ERROR]: { referenceStatus: 400 },
    [PROXY_ERROR.HTTP_RESPONSE_HEADER_SECTION_SIZE]: { referenceStatus: 502 },
    [PROXY_ERROR.HTTP_RESPONSE_INCOMPLETE]: { referenceStatus: 502, loggedByBackend: true },
    [PROXY_ERROR.HTTP_RESPONSE_TIMEOUT]: { referenceStatus: 504, loggedByBackend: true },
    [PROXY_ERROR.PROXY_INTERNAL_ERROR]: { referenceStatus: 500 },
    [FREVO_ERROR.INTERNAL_ERROR]: { referenceStatus: 500 },
};

const REFERENCE_STATUS_BY_FAULT: Readonly<Record<SimulatedFault, number>> = {
    [SIMULATED_FAULT.ERROR]: 500,
    [SIMULATED_FAULT.DROP]: 502,
    [SIMULATED_FAULT.CUT]: 502,
};

export function explainError({ error, chaos }: Pick<FailedExchange, "error" | "chaos">, locale: Locale): ErrorExplanation {
    if (chaos?.fault !== undefined) return explainFault(chaos.fault, locale);
    const cause = explainCause(error, locale);
    const verdict = TRAFFIC_MESSAGES[locale].verdicts[error.origin];
    return { ...cause, verdict, referenceUrl: mdnStatusUrl(cause.referenceStatus, locale) };
}

export function explainFault(fault: SimulatedFault, locale: Locale): ErrorExplanation {
    const { causesByFault, simulatedVerdict } = TRAFFIC_MESSAGES[locale];
    const referenceStatus = REFERENCE_STATUS_BY_FAULT[fault];
    return { ...causesByFault[fault], referenceStatus, verdict: simulatedVerdict, referenceUrl: mdnStatusUrl(referenceStatus, locale) };
}

// O status decide quando ele já diz o caso: as recusas da conexão, que têm todas o mesmo tipo, e o 503, que leva o
// tipo da falha que tirou o último backend do rodízio, mas significa que nenhum estava de pé.
function explainCause({ status, type }: ExchangeError, locale: Locale): CauseExplanation {
    const { causesByStatus, causesByType } = TRAFFIC_MESSAGES[locale];
    const textsByStatus: Readonly<Partial<Record<number, CauseText>>> = causesByStatus;
    const textForStatus = textsByStatus[status];
    if (textForStatus !== undefined) return { ...textForStatus, referenceStatus: status };
    return { ...causesByType[type], ...REFERENCES_BY_TYPE[type] };
}
