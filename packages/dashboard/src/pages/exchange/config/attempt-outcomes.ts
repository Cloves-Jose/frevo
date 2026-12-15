import { ATTEMPT_RESPONDED, PROXY_ERROR, type Attempt } from "@frevo/events";

const OUTCOME_LABELS: Readonly<Partial<Record<Attempt["outcome"], string>>> = {
    [ATTEMPT_RESPONDED]: "respondeu",
    [PROXY_ERROR.CONNECTION_REFUSED]: "recusou a conexão",
    [PROXY_ERROR.CONNECTION_TERMINATED]: "fechou a conexão sem responder",
    [PROXY_ERROR.CONNECTION_TIMEOUT]: "não aceitou a conexão no prazo",
    [PROXY_ERROR.DNS_ERROR]: "não foi encontrado no DNS",
    [PROXY_ERROR.HTTP_PROTOCOL_ERROR]: "respondeu algo que não é HTTP válido",
    [PROXY_ERROR.HTTP_RESPONSE_HEADER_SECTION_SIZE]: "respondeu com cabeçalhos grandes demais",
    [PROXY_ERROR.HTTP_RESPONSE_INCOMPLETE]: "fechou a conexão no meio da resposta",
    [PROXY_ERROR.HTTP_RESPONSE_TIMEOUT]: "não respondeu no prazo",
};

// Os outros tipos da RFC 9209 não vêm de uma tentativa; se um dia vierem, o código já diz alguma coisa.
export function outcomeLabelOf({ outcome }: Attempt): string {
    return OUTCOME_LABELS[outcome] ?? outcome;
}
