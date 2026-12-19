import { ATTEMPT_RESPONDED, PROXY_ERROR, type Attempt } from "@frevo/events";

import type { Locale } from "../../../shared/i18n";
import { EXCHANGE_MESSAGES } from "../i18n";

// Como uma tentativa pode terminar; os outros tipos de erro da RFC 9209 não vêm de uma tentativa.
export type AttemptOutcome =
    | typeof ATTEMPT_RESPONDED
    | typeof PROXY_ERROR.CONNECTION_REFUSED
    | typeof PROXY_ERROR.CONNECTION_TERMINATED
    | typeof PROXY_ERROR.CONNECTION_TIMEOUT
    | typeof PROXY_ERROR.DNS_ERROR
    | typeof PROXY_ERROR.HTTP_PROTOCOL_ERROR
    | typeof PROXY_ERROR.HTTP_RESPONSE_HEADER_SECTION_SIZE
    | typeof PROXY_ERROR.HTTP_RESPONSE_INCOMPLETE
    | typeof PROXY_ERROR.HTTP_RESPONSE_TIMEOUT
    | typeof PROXY_ERROR.PROXY_INTERNAL_ERROR;

// Se um dia vier outro tipo, o código já diz alguma coisa.
export function outcomeLabelOf({ outcome }: Attempt, locale: Locale): string {
    const labels: Readonly<Partial<Record<Attempt["outcome"], string>>> = EXCHANGE_MESSAGES[locale].attempts.outcomes;
    return labels[outcome] ?? outcome;
}
