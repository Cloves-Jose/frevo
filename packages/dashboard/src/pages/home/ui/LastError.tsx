import type { ExchangeError, FailedExchange } from "@frevo/events";

import {
    ExchangeLink,
    explainError,
    FailurePath,
    ORIGIN_VERDICTS,
    referenceUrlOf,
    requestLineOf,
    selectHasSnapshot,
    selectLastFailure,
    useTrafficSelector,
} from "../../../entities/traffic";
import { formatClockTime, joinClasses, STATUS_CLASS, statusClassOf } from "../../../shared/lib";
import { EmptyNote } from "../../../shared/ui/empty-note";
import { Panel } from "../../../shared/ui/panel";

const BADGE_CLASSES = "rounded-sm px-2 py-1 text-code-sm";
const CLIENT_ERROR_BADGE = "bg-warning-bg text-warning";
const FAILURE_BADGE = "bg-danger-bg text-danger";

// A falha mais recente que o frevo detectou: o que foi pedido, onde falhou, de quem é a culpa e o que fazer.
export function LastError() {
    const hasSnapshot = useTrafficSelector(selectHasSnapshot);
    const lastFailure = useTrafficSelector(selectLastFailure);
    return (
        <Panel title="Último erro">
            <LastErrorContent hasSnapshot={hasSnapshot} lastFailure={lastFailure} />
        </Panel>
    );
}

interface LastErrorContentProps {
    hasSnapshot: boolean;
    lastFailure: FailedExchange | undefined;
}

function LastErrorContent({ hasSnapshot, lastFailure }: Readonly<LastErrorContentProps>) {
    if (!hasSnapshot) return <EmptyNote>Aguardando o frevo.</EmptyNote>;
    if (lastFailure === undefined) return <EmptyNote>Nenhuma falha desde que o frevo começou.</EmptyNote>;
    return <FailureDetails exchange={lastFailure} />;
}

function FailureDetails({ exchange }: Readonly<{ exchange: FailedExchange }>) {
    const { error } = exchange;
    return (
        <div className="flex flex-col gap-3">
            <p className="flex min-w-0 items-center gap-3">
                <span className={joinClasses(BADGE_CLASSES, statusBadgeClassesFor(error.status))}>{error.status}</span>
                <code className="truncate text-code text-ink">
                    <ExchangeLink exchange={exchange} label={requestLineOf(exchange)} />
                </code>
                <span className="text-code-sm text-ink-muted">{formatClockTime(exchange.startedAt)}</span>
            </p>
            <FailurePath exchange={exchange} />
            <ErrorExplanationBox error={error} />
        </div>
    );
}

// Um 4xx foi recusado por culpa da requisição; o resto (5xx, ou uma resposta que falhou no meio) é uma falha.
function statusBadgeClassesFor(status: number): string {
    return statusClassOf(status) === STATUS_CLASS.CLIENT_ERROR ? CLIENT_ERROR_BADGE : FAILURE_BADGE;
}

function ErrorExplanationBox({ error }: Readonly<{ error: ExchangeError }>) {
    const explanation = explainError(error);
    return (
        <div className="flex flex-col gap-1 rounded-lg bg-surface-raised p-3">
            <p className="text-body-sm font-semibold text-ink">{ORIGIN_VERDICTS[error.origin]}</p>
            <p className="text-body-sm text-ink">{explanation.whatHappened} {explanation.whatToDo}</p>
            <a href={referenceUrlOf(explanation)} target="_blank" rel="noreferrer" className="w-fit text-body-sm text-accent-ink underline">
                Entenda este erro
            </a>
        </div>
    );
}
