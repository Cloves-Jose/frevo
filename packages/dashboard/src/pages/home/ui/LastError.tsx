import type { ExchangeError } from "@frevo/events";

import { useTrafficState, type TrafficData } from "../../../entities/traffic";
import { joinClasses } from "../../../shared/lib";
import { explainError, ORIGIN_VERDICTS, referenceUrlOf } from "../config/error-explanations";
import { formatClockTime } from "../lib/clock-time";
import { findLastFailure, requestLineOf, type FailedExchange } from "../lib/last-failure";
import { FailurePath } from "./FailurePath";
import { EmptyNote, Panel } from "./Panel";

const BADGE_CLASSES = "rounded-sm px-2 py-1 text-code-sm";
const CLIENT_ERROR_BADGE = "bg-warning-bg text-warning";
const FAILURE_BADGE = "bg-danger-bg text-danger";
const CLIENT_ERROR_MIN = 400;
const SERVER_ERROR_MIN = 500;

// A falha mais recente que o frevo detectou: o que foi pedido, onde falhou, de quem é a culpa e o que fazer.
export function LastError() {
    const { traffic } = useTrafficState();
    return (
        <Panel title="Último erro">
            <LastErrorContent traffic={traffic} />
        </Panel>
    );
}

function LastErrorContent({ traffic }: Readonly<{ traffic: TrafficData | undefined }>) {
    if (traffic === undefined) return <EmptyNote>Aguardando o frevo.</EmptyNote>;
    const failure = findLastFailure(traffic.exchanges);
    if (failure === undefined) return <EmptyNote>Nenhuma falha nas últimas trocas.</EmptyNote>;
    return <FailureDetails exchange={failure} />;
}

function FailureDetails({ exchange }: Readonly<{ exchange: FailedExchange }>) {
    const { error } = exchange;
    return (
        <div className="flex flex-col gap-3">
            <p className="flex min-w-0 items-center gap-3">
                <span className={joinClasses(BADGE_CLASSES, statusBadgeClassesFor(error.status))}>{error.status}</span>
                <code className="truncate text-code text-ink">{requestLineOf(exchange)}</code>
                <span className="text-code-sm text-ink-muted">{formatClockTime(exchange.startedAt)}</span>
            </p>
            <FailurePath exchange={exchange} />
            <ErrorExplanationBox error={error} />
        </div>
    );
}

// Um 4xx foi recusado por culpa da requisição; o resto (5xx, ou uma resposta que falhou no meio) é uma falha.
function statusBadgeClassesFor(status: number): string {
    return isClientError(status) ? CLIENT_ERROR_BADGE : FAILURE_BADGE;
}

function isClientError(status: number): boolean {
    return status >= CLIENT_ERROR_MIN && status < SERVER_ERROR_MIN;
}

function ErrorExplanationBox({ error }: Readonly<{ error: ExchangeError }>) {
    const explanation = explainError(error);
    return (
        <div className="flex flex-col gap-1 rounded-lg bg-surface-raised p-3">
            <p className="text-body-sm font-semibold text-ink">{ORIGIN_VERDICTS[error.origin]}</p>
            <p className="text-body-sm text-ink">{explanation.text}</p>
            <a href={referenceUrlOf(explanation)} target="_blank" rel="noreferrer" className="w-fit text-body-sm text-accent-ink underline">
                Entenda este erro
            </a>
        </div>
    );
}
