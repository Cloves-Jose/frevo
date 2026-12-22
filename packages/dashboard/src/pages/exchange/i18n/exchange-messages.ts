import type { Completion, SimulatedFault, TunnelCloser } from "@frevo/events";
import type { ReactNode } from "react";

import type { CorsBlock, CorsProblem } from "../../../entities/traffic";
import type { AttemptOutcome } from "../config/attempt-outcomes";
import type { ChangeReasonName } from "../config/header-changes";
import type { HeaderChange } from "../lib/header-comparison";
import type { ReplayStateKind } from "../model/replay-state";

export interface CorsExplanation {
    whatHappened: string;
    whatToDo: string;
}

// O que procurar no log do backend: o horário da troca, o id que o frevo enviou a ele e a rota.
export interface LogSearch {
    time: string;
    requestId: ReactNode;
    route: ReactNode;
}

export interface ExchangeMessages {
    page: {
        breadcrumb: string;
        liveTraffic: string;
        exchange(id: string): string;
        subtitle: string;
        notRetained(retained: number): string;
        seeLiveTraffic: string;
        lasted(duration: string): string;
        backend: string;
        // O link para a troca original, no subtítulo de uma repetição.
        replayOf(id: string): string;
    };
    replay: {
        button: string;
        // O aviso embaixo do botão em cada momento da repetição.
        notes: Readonly<Record<ReplayStateKind, string>>;
        // Quando o frevo não guardou a requisição, e o botão fica desligado.
        notKept: string;
    };
    curl: {
        button: string;
        copied: string;
        failed: string;
        bodyOmitted(size: string): string;
        valuesMasked: string;
        placeholder: string;
    };
    whatHappened: {
        title: string;
        whatToDo: string;
        learnMore: string;
        learnStatus(status: string): string;
        searchLog(search: LogSearch): ReactNode;
    };
    cors: {
        title: string;
        blocked(origin: ReactNode): ReactNode;
        note: string;
        learnMore: string;
        problems: Readonly<Record<CorsProblem, (block: CorsBlock) => CorsExplanation>>;
    };
    attempts: AttemptMessages;
    timeline: {
        title: string;
        total(duration: string): string;
        failedHere: string;
        // Quando a requisição precisou sair duas vezes, porque a conexão reaproveitada já não servia.
        replacedConnection: string;
        steps: TimelineStepMessages;
        notes: FailureNoteMessages;
    };
    // O que acompanha o código no selo do título.
    statusNotes: { proxy: string; connection: string };
    completions: Readonly<Record<Completion, string>>;
    summary: SummaryMessages;
    headers: HeaderMessages;
    received: {
        title: string;
        total(size: string): string;
        noLine: string;
        note: string;
    };
    responses: {
        backendTitle: string;
        noneTitle: string;
        noneNote: string;
        clientTitle: string;
        tunnelBody: string;
        noBody: string;
        sendingBody: string;
        body(size: string): string;
        bodiesNotShown: string;
    };
}

export interface AttemptMessages {
    title: string;
    connectedIn(duration: string): string;
    reusedConnection: string;
    note: string;
    outcomes: Readonly<Record<AttemptOutcome, string>>;
}

export interface TimelineStepMessages {
    arrival: string;
    simulatedLatency: string;
    requestWait: string;
    attempts(count: number): string;
    frevoDecision: string;
    frevoAnswer: string;
    connection: string;
    reusedConnection: string;
    sending: string;
    responseWait: string;
    tunnel: string;
    delivery(status: number): string;
}

// Por que o frevo parou de esperar: a primeira dúvida diante de um 502 ou de um 504 é se foi um timeout.
export interface FailureNoteMessages {
    closedByBackend(responseTimeout: string): string;
    refused: string;
    connectTimeout(timeout: string): string;
    responseTimeout(timeout: string): string;
    bodyCut: string;
    simulated: string;
}

export interface SummaryMessages {
    title: string;
    time: string;
    duration: string;
    kind: string;
    backend: string;
    client: string;
    simulatedLatency: string;
    simulatedFault: string;
    sentBody: string;
    receivedBytes: string;
    fromBackend: string;
    toClient: string;
    clientToBackend: string;
    backendToClient: string;
    closedBy: string;
    response: string;
    closers: Readonly<Record<TunnelCloser, string>>;
    faults: Readonly<Record<SimulatedFault, string>>;
}

export interface HeaderMessages {
    title: string;
    comparedTitle: string;
    caption: string;
    comparedCaption: string;
    maskedNote: string;
    rewritten: string;
    columns: { header: string; toFrevo: string; toBackend: string; why: string };
    changes: Readonly<Record<HeaderChange, string>>;
    removed: string;
    reasons: Readonly<Record<ChangeReasonName, string>>;
    readTheRule: string;
    reveal: string;
    hide: string;
}
