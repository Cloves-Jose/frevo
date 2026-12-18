import type { ExchangeErrorType, ResponseOrigin, SimulatedFault } from "@frevo/events";

import type { PathPart } from "../lib/failure-path";

export interface CauseText {
    whatHappened: string;
    whatToDo: string;
}

// Os status que já dizem o caso, sem depender do tipo do erro.
export type ExplainedStatus = 400 | 408 | 413 | 431 | 501 | 503 | 505;

export interface TrafficMessages {
    waitingForFrevo: string;
    inProgress: string;
    emptyRequest: string;
    client: string;
    backend: string;
    // O que o diagrama do caminho mostra, dito para o leitor de tela.
    failedPart: Readonly<Record<PathPart, string>>;
    // De onde veio a falha, antes da explicação: a primeira pergunta de quem vê um erro é se ele é do próprio código.
    verdicts: Readonly<Record<ResponseOrigin, string>>;
    simulatedVerdict: string;
    causesByStatus: Readonly<Record<ExplainedStatus, CauseText>>;
    causesByType: Readonly<Record<ExchangeErrorType, CauseText>>;
    // O backend respondeu de verdade, e o que interessa é a reação do cliente.
    causesByFault: Readonly<Record<SimulatedFault, CauseText>>;
}
