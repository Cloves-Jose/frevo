import type { FailedExchange } from "@frevo/events";

import {
    ExchangeLink,
    explainError,
    FailurePath,
    requestLineOf,
    selectHasSnapshot,
    selectLastFailure,
    useTrafficSelector,
    WaitingNote,
} from "../../../entities/traffic";
import { useLocale, useMessages } from "../../../shared/i18n";
import { formatClockTime, joinClasses, STATUS_CLASS, statusClassOf } from "../../../shared/lib";
import { EmptyNote } from "../../../shared/ui/empty-note";
import { Panel } from "../../../shared/ui/panel";
import { HOME_MESSAGES } from "../i18n";

const BADGE_CLASSES = "rounded-sm px-2 py-1 text-code-sm";
const CLIENT_ERROR_BADGE = "bg-warning-bg text-warning";
const FAILURE_BADGE = "bg-danger-bg text-danger";

// A falha mais recente que o frevo detectou: o que foi pedido, onde falhou, de quem é a culpa e o que fazer.
export function LastError() {
    const { title } = useMessages(HOME_MESSAGES).lastError;
    const hasSnapshot = useTrafficSelector(selectHasSnapshot);
    const lastFailure = useTrafficSelector(selectLastFailure);
    return (
        <Panel title={title}>
            <LastErrorContent hasSnapshot={hasSnapshot} lastFailure={lastFailure} />
        </Panel>
    );
}

interface LastErrorContentProps {
    hasSnapshot: boolean;
    lastFailure: FailedExchange | undefined;
}

function LastErrorContent({ hasSnapshot, lastFailure }: Readonly<LastErrorContentProps>) {
    const { noFailure } = useMessages(HOME_MESSAGES).lastError;
    if (!hasSnapshot) return <WaitingNote />;
    if (lastFailure === undefined) return <EmptyNote>{noFailure}</EmptyNote>;
    return <FailureDetails exchange={lastFailure} />;
}

function FailureDetails({ exchange }: Readonly<{ exchange: FailedExchange }>) {
    const locale = useLocale();
    const { error } = exchange;
    return (
        <div className="flex flex-col gap-3">
            <p className="flex min-w-0 items-center gap-3">
                <span className={joinClasses(BADGE_CLASSES, statusBadgeClassesFor(error.status))}>{error.status}</span>
                <code className="truncate text-code text-ink">
                    <ExchangeLink exchange={exchange} label={requestLineOf(exchange, locale)} />
                </code>
                <span className="text-code-sm text-ink-muted">{formatClockTime(exchange.startedAt, locale)}</span>
            </p>
            <FailurePath exchange={exchange} />
            <ErrorExplanationBox exchange={exchange} />
        </div>
    );
}

// Um 4xx foi recusado por culpa da requisição; o resto (5xx, ou uma resposta que falhou no meio) é uma falha.
function statusBadgeClassesFor(status: number): string {
    return statusClassOf(status) === STATUS_CLASS.CLIENT_ERROR ? CLIENT_ERROR_BADGE : FAILURE_BADGE;
}

function ErrorExplanationBox({ exchange }: Readonly<{ exchange: FailedExchange }>) {
    const { learnMore } = useMessages(HOME_MESSAGES).lastError;
    const explanation = explainError(exchange, useLocale());
    return (
        <div className="flex flex-col gap-1 rounded-lg bg-surface-raised p-3">
            <p className="text-body-sm font-semibold text-ink">{explanation.verdict}</p>
            <p className="text-body-sm text-ink">{explanation.whatHappened} {explanation.whatToDo}</p>
            <a href={explanation.referenceUrl} target="_blank" rel="noreferrer" className="w-fit text-body-sm text-accent-ink underline">
                {learnMore}
            </a>
        </div>
    );
}
