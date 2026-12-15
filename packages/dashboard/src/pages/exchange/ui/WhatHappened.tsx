import type { FailedExchange } from "@frevo/events";

import { explainError, FailurePath, ORIGIN_VERDICTS, referenceUrlOf, requestLineOf } from "../../../entities/traffic";
import { formatClockTime } from "../../../shared/lib";
import { Panel } from "../../../shared/ui/panel";

// O que aconteceu, de onde veio e o que fazer, com o caminho marcado onde a troca falhou.
export function WhatHappened({ exchange }: Readonly<{ exchange: FailedExchange }>) {
    const explanation = explainError(exchange.error);
    return (
        <Panel title="O que aconteceu">
            <FailurePath exchange={exchange} captionClasses="text-body-sm text-ink-muted" />
            <div className="mt-4 flex flex-col gap-2 rounded-lg bg-surface-raised p-4 text-body text-ink">
                <p className="text-body-sm font-semibold">{ORIGIN_VERDICTS[exchange.error.origin]}</p>
                <p>{explanation.whatHappened}</p>
                <p>
                    <strong className="font-semibold">O que fazer:</strong> {explanation.whatToDo}
                </p>
                {explanation.loggedByBackend && <LogSearchHint exchange={exchange} />}
                <a href={referenceUrlOf(explanation)} target="_blank" rel="noreferrer" className="w-fit text-body-sm text-accent-ink underline">
                    {referenceLabelOf(exchange, explanation.referenceStatus)}
                </a>
            </div>
        </Panel>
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
function referenceLabelOf({ response }: FailedExchange, referenceStatus: number): string {
    if (response.status !== referenceStatus) return "Entenda este erro";
    return `Entenda o ${response.status} ${response.reason}`.trimEnd();
}
