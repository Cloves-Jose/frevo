import { FAILED_HOP, RESPONSE_ORIGIN, type FailedHop, type ResponseOrigin } from "@frevo/events";

import type { FailedExchange } from "./last-failure";

// As partes do caminho cliente → frevo → backend que podem ter falhado.
export const PATH_PART = {
    CLIENT_LINK: "client-link",
    FREVO: "frevo",
    BACKEND_LINK: "backend-link",
} as const;

export type PathPart = (typeof PATH_PART)[keyof typeof PATH_PART];

const FAILED_PART_BY_HOP: Record<FailedHop, (origin: ResponseOrigin) => PathPart> = {
    [FAILED_HOP.CLIENT_FREVO]: () => PATH_PART.CLIENT_LINK,
    [FAILED_HOP.FREVO]: () => PATH_PART.FREVO,
    [FAILED_HOP.FREVO_BACKEND]: () => PATH_PART.BACKEND_LINK,
    // No meio do corpo, a falha é de quem o produzia: o backend, do outro lado do frevo, ou as rotas do próprio frevo.
    [FAILED_HOP.RESPONSE_BODY]: (origin) => (origin === RESPONSE_ORIGIN.BACKEND ? PATH_PART.BACKEND_LINK : PATH_PART.FREVO),
};

// O que o diagrama mostra, dito para o leitor de tela.
export const FAILED_PART_DESCRIPTIONS: Record<PathPart, string> = {
    [PATH_PART.CLIENT_LINK]: "A falha foi entre o cliente e o frevo.",
    [PATH_PART.FREVO]: "A falha foi no próprio frevo.",
    [PATH_PART.BACKEND_LINK]: "A falha foi entre o frevo e o backend.",
};

export function failedPartOf({ error }: FailedExchange): PathPart {
    return FAILED_PART_BY_HOP[error.hop](error.origin);
}

// O backend entra no caminho quando a requisição chegou a ir até ele, ou quando a falha foi na conversa com ele.
export function backendLabelOf(exchange: FailedExchange): string | undefined {
    const backend = exchange.backend ?? exchange.attempts.at(-1)?.backend;
    if (backend !== undefined) return `backend ${backend}`;
    return failedPartOf(exchange) === PATH_PART.BACKEND_LINK ? "backend" : undefined;
}
