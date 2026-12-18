import { SIMULATED_FAULT, type ExchangeEvent, type FailedExchange } from "@frevo/events";
import type { ReactNode } from "react";

import { explainError, explainFault, FailurePath, requestLineOf, type ErrorExplanation } from "../../../entities/traffic";
import { useLocale, useMessages } from "../../../shared/i18n";
import { formatClockTime } from "../../../shared/lib";
import { Panel } from "../../../shared/ui/panel";
import { EXCHANGE_MESSAGES } from "../i18n";
import { WhatToDo } from "./WhatToDo";

// O que aconteceu, de onde veio e o que fazer, com o caminho marcado onde a troca falhou.
export function WhatHappened({ exchange }: Readonly<{ exchange: FailedExchange }>) {
    const { title } = useMessages(EXCHANGE_MESSAGES).whatHappened;
    const explanation = explainError(exchange, useLocale());
    return (
        <Panel title={title}>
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
    const { title } = useMessages(EXCHANGE_MESSAGES).whatHappened;
    return (
        <Panel title={title}>
            <Explanation explanation={explainFault(SIMULATED_FAULT.ERROR, useLocale())} exchange={exchange} />
        </Panel>
    );
}

interface ExplanationProps {
    explanation: ErrorExplanation;
    exchange: ExchangeEvent;
    children?: ReactNode;
}

function Explanation({ explanation, exchange, children }: Readonly<ExplanationProps>) {
    const messages = useMessages(EXCHANGE_MESSAGES).whatHappened;
    const status = statusExplainedBy(explanation, exchange);
    return (
        <div className="flex flex-col gap-2 rounded-lg bg-surface-raised p-4 text-body text-ink">
            <p className="text-body-sm font-semibold">{explanation.verdict}</p>
            <p>{explanation.whatHappened}</p>
            <WhatToDo>{explanation.whatToDo}</WhatToDo>
            {children}
            <a href={explanation.referenceUrl} target="_blank" rel="noreferrer" className="w-fit text-body-sm text-accent-ink underline">
                {status === undefined ? messages.learnMore : messages.learnStatus(status)}
            </a>
        </div>
    );
}

// Com o que procurar no log do backend: o horário da troca, o id que o frevo enviou a ele e a rota.
function LogSearchHint({ exchange }: Readonly<{ exchange: FailedExchange }>) {
    const locale = useLocale();
    const { searchLog } = useMessages(EXCHANGE_MESSAGES).whatHappened;
    return (
        <p>
            {searchLog({
                time: formatClockTime(exchange.startedAt, locale),
                requestId: <code className="text-code wrap-anywhere">{exchange.requestId}</code>,
                route: <code className="text-code wrap-anywhere">{requestLineOf(exchange, locale)}</code>,
            })}
        </p>
    );
}

// O status que dá nome ao link, quando a página é a dele. Numa falha no meio do corpo, o cliente recebeu um 200, e a
// página que explica o problema é a do 502.
function statusExplainedBy({ referenceStatus }: ErrorExplanation, { response }: ExchangeEvent): string | undefined {
    return response.status === referenceStatus ? `${response.status} ${response.reason}`.trimEnd() : undefined;
}
