import { SIMULATED_FAULT, type ExchangeEvent, type FailedExchange } from "@frevo/events";
import type { ReactNode } from "react";

import { explainError, explainFault, FailurePath, referenceUrlOf, requestLineOf, type ErrorExplanation } from "../../../entities/traffic";
import { formatClockTime } from "../../../shared/lib";
import { Panel } from "../../../shared/ui/panel";

const TITLE = "O que aconteceu";

// O que aconteceu, de onde veio e o que fazer, com o caminho marcado onde a troca falhou.
export function WhatHappened({ exchange }: Readonly<{ exchange: FailedExchange }>) {
    const explanation = explainError(exchange);
    return (
        <Panel title={TITLE}>
            <FailurePath exchange={exchange} captionClasses="text-body-sm text-ink-muted" />
            <div className="mt-4">
                <Explanation explanation={explanation} exchange={exchange}>
                    {explanation.loggedByBackend && <LogSearchHint exchange={exchange} />}
                </Explanation>
            </div>
        </Panel>
    );
}

// Um 500 simulado não é uma falha que o frevo detectou, e não tem um trecho do caminho a marcar.
export function SimulatedError({ exchange }: Readonly<{ exchange: ExchangeEvent }>) {
    return (
        <Panel title={TITLE}>
            <Explanation explanation={explainFault(SIMULATED_FAULT.ERROR)} exchange={exchange} />
        </Panel>
    );
}

interface ExplanationProps {
    explanation: ErrorExplanation;
    exchange: ExchangeEvent;
    children?: ReactNode;
}

function Explanation({ explanation, exchange, children }: Readonly<ExplanationProps>) {
    return (
        <div className="flex flex-col gap-2 rounded-lg bg-surface-raised p-4 text-body text-ink">
            <p className="text-body-sm font-semibold">{explanation.verdict}</p>
            <p>{explanation.whatHappened}</p>
            <p>
                <strong className="font-semibold">O que fazer:</strong> {explanation.whatToDo}
            </p>
            {children}
            <a href={referenceUrlOf(explanation)} target="_blank" rel="noreferrer" className="w-fit text-body-sm text-accent-ink underline">
                {referenceLabelOf(exchange, explanation.referenceStatus)}
            </a>
        </div>
    );
}

// Com o que procurar no log do backend: o horário da troca, o id que o frevo enviou a ele e a rota.
function LogSearchHint({ exchange }: Readonly<{ exchange: FailedExchange }>) {
    return (
        <p>
            No log, procure por volta das {formatClockTime(exchange.startedAt)}, pelo X-Request-Id{" "}
            <code className="text-code wrap-anywhere">{exchange.requestId}</code> ou por{" "}
            <code className="text-code wrap-anywhere">{requestLineOf(exchange)}</code>.
        </p>
    );
}

// Com o nome do status quando a página é a dele. Numa falha no meio do corpo, o cliente recebeu um 200, e a página que
// explica o problema é a do 502.
function referenceLabelOf({ response }: ExchangeEvent, referenceStatus: number): string {
    if (response.status !== referenceStatus) return "Entenda este erro";
    return `Entenda o ${response.status} ${response.reason}`.trimEnd();
}
