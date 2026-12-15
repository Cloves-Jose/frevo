import { HEADER_CHANGE, type ComparedHeader, type HeaderChange } from "../lib/header-comparison";

// Por que um cabeçalho mudou no caminho, e onde ler a regra, quando ela é do protocolo.
export interface ChangeReason {
    text: string;
    referenceUrl?: string;
}

const CHANGE_REASONS = {
    OWN_CONNECTION: "cada salto tem a própria conexão",
    CALCULATED: "calculado pelo frevo",
    BODY_ALREADY_READ: "o frevo já leu o corpo inteiro",
    CLIENT_VALUE_DISCARDED: "o valor do cliente é descartado",
} as const;

// RFC 9110 §7.6.1. O que o frevo tira da requisição, fora os casos abaixo, são os campos que só valem para uma conexão:
// os da norma e os que o próprio cliente listou no Connection.
const HOP_BY_HOP: ChangeReason = {
    text: "campo de salto",
    referenceUrl: "https://www.rfc-editor.org/rfc/rfc9110#section-7.6.1",
};

type ReasonsByChange = Readonly<Partial<Record<HeaderChange, string>>>;

const REASONS_BY_HEADER: Readonly<Record<string, ReasonsByChange>> = {
    connection: {
        [HEADER_CHANGE.CHANGED]: CHANGE_REASONS.OWN_CONNECTION,
        [HEADER_CHANGE.ADDED]: CHANGE_REASONS.OWN_CONNECTION,
    },
    "content-length": {
        [HEADER_CHANGE.SAME]: CHANGE_REASONS.CALCULATED,
        [HEADER_CHANGE.CHANGED]: CHANGE_REASONS.CALCULATED,
        [HEADER_CHANGE.ADDED]: CHANGE_REASONS.CALCULATED,
    },
    expect: { [HEADER_CHANGE.REMOVED]: CHANGE_REASONS.BODY_ALREADY_READ },
    host: { [HEADER_CHANGE.ADDED]: "obrigatório no HTTP/1.1" },
    "x-forwarded-for": {
        [HEADER_CHANGE.ADDED]: "endereço do cliente",
        [HEADER_CHANGE.CHANGED]: "endereço do cliente no fim da lista",
    },
    "x-forwarded-host": {
        [HEADER_CHANGE.ADDED]: "host pedido",
        [HEADER_CHANGE.CHANGED]: CHANGE_REASONS.CLIENT_VALUE_DISCARDED,
        [HEADER_CHANGE.REMOVED]: CHANGE_REASONS.CLIENT_VALUE_DISCARDED,
    },
    "x-forwarded-prefix": {
        [HEADER_CHANGE.ADDED]: "prefixo tirado do caminho",
        [HEADER_CHANGE.CHANGED]: CHANGE_REASONS.CLIENT_VALUE_DISCARDED,
        [HEADER_CHANGE.REMOVED]: CHANGE_REASONS.CLIENT_VALUE_DISCARDED,
    },
    "x-forwarded-proto": {
        [HEADER_CHANGE.ADDED]: "protocolo original",
        [HEADER_CHANGE.CHANGED]: CHANGE_REASONS.CLIENT_VALUE_DISCARDED,
    },
    "x-request-id": {
        [HEADER_CHANGE.ADDED]: "correlação nos logs",
        [HEADER_CHANGE.CHANGED]: "o do cliente não era um id aceitável",
    },
};

export function changeReasonOf({ name, change }: ComparedHeader): ChangeReason | undefined {
    const text = REASONS_BY_HEADER[name]?.[change];
    if (text !== undefined) return { text };
    return change === HEADER_CHANGE.REMOVED ? HOP_BY_HOP : undefined;
}
