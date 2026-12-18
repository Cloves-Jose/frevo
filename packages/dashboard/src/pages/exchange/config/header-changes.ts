import type { Locale } from "../../../shared/i18n";
import { EXCHANGE_MESSAGES } from "../i18n";
import { HEADER_CHANGE, type ComparedHeader, type HeaderChange } from "../lib/header-comparison";

// Por que um cabeçalho mudou no caminho, e onde ler a regra, quando ela é do protocolo.
export interface ChangeReason {
    text: string;
    referenceUrl?: string;
}

// Os motivos, pelo nome; o texto de cada um fica no i18n.
const REASON = {
    OWN_CONNECTION: "own-connection",
    CALCULATED: "calculated",
    BODY_ALREADY_READ: "body-already-read",
    CLIENT_VALUE_DISCARDED: "client-value-discarded",
    REQUIRED: "required",
    CLIENT_ADDRESS: "client-address",
    CLIENT_ADDRESS_APPENDED: "client-address-appended",
    REQUESTED_HOST: "requested-host",
    STRIPPED_PREFIX: "stripped-prefix",
    ORIGINAL_PROTOCOL: "original-protocol",
    LOG_CORRELATION: "log-correlation",
    UNACCEPTABLE_ID: "unacceptable-id",
    HOP_BY_HOP: "hop-by-hop",
} as const;

export type ChangeReasonName = (typeof REASON)[keyof typeof REASON];

// RFC 9110 §7.6.1. O que o frevo tira da requisição, fora os casos abaixo, são os campos que só valem para uma conexão:
// os da norma e os que o próprio cliente listou no Connection.
const HOP_BY_HOP_REFERENCE_URL = "https://www.rfc-editor.org/rfc/rfc9110#section-7.6.1";

type ReasonsByChange = Readonly<Partial<Record<HeaderChange, ChangeReasonName>>>;

const REASONS_BY_HEADER: Readonly<Record<string, ReasonsByChange>> = {
    connection: {
        [HEADER_CHANGE.CHANGED]: REASON.OWN_CONNECTION,
        [HEADER_CHANGE.ADDED]: REASON.OWN_CONNECTION,
    },
    "content-length": {
        [HEADER_CHANGE.SAME]: REASON.CALCULATED,
        [HEADER_CHANGE.CHANGED]: REASON.CALCULATED,
        [HEADER_CHANGE.ADDED]: REASON.CALCULATED,
    },
    expect: { [HEADER_CHANGE.REMOVED]: REASON.BODY_ALREADY_READ },
    host: { [HEADER_CHANGE.ADDED]: REASON.REQUIRED },
    "x-forwarded-for": {
        [HEADER_CHANGE.ADDED]: REASON.CLIENT_ADDRESS,
        [HEADER_CHANGE.CHANGED]: REASON.CLIENT_ADDRESS_APPENDED,
    },
    "x-forwarded-host": {
        [HEADER_CHANGE.ADDED]: REASON.REQUESTED_HOST,
        [HEADER_CHANGE.CHANGED]: REASON.CLIENT_VALUE_DISCARDED,
        [HEADER_CHANGE.REMOVED]: REASON.CLIENT_VALUE_DISCARDED,
    },
    "x-forwarded-prefix": {
        [HEADER_CHANGE.ADDED]: REASON.STRIPPED_PREFIX,
        [HEADER_CHANGE.CHANGED]: REASON.CLIENT_VALUE_DISCARDED,
        [HEADER_CHANGE.REMOVED]: REASON.CLIENT_VALUE_DISCARDED,
    },
    "x-forwarded-proto": {
        [HEADER_CHANGE.ADDED]: REASON.ORIGINAL_PROTOCOL,
        [HEADER_CHANGE.CHANGED]: REASON.CLIENT_VALUE_DISCARDED,
    },
    "x-request-id": {
        [HEADER_CHANGE.ADDED]: REASON.LOG_CORRELATION,
        [HEADER_CHANGE.CHANGED]: REASON.UNACCEPTABLE_ID,
    },
};

export function changeReasonOf({ name, change }: ComparedHeader, locale: Locale): ChangeReason | undefined {
    const { reasons } = EXCHANGE_MESSAGES[locale].headers;
    const reason = REASONS_BY_HEADER[name]?.[change];
    if (reason !== undefined) return { text: reasons[reason] };
    if (change !== HEADER_CHANGE.REMOVED) return undefined;
    return { text: reasons[REASON.HOP_BY_HOP], referenceUrl: HOP_BY_HOP_REFERENCE_URL };
}
