import type { ExchangeEvent } from "@frevo/events";

import { formatExchangeDuration, requestTargetOf } from "../../../entities/traffic";
import { formatDayAndTime } from "../../../shared/lib";
import { StatusBadge } from "../../../shared/ui/status-badge";
import { statusAppearanceOf, statusNoteOf } from "../config/status-notes";
import { backendOf } from "../lib/summary";

// O método e o caminho ou, numa recusa, a primeira linha como chegou; ao lado, o status no selo.
export function ExchangeTitle({ exchange }: Readonly<{ exchange: ExchangeEvent }>) {
    const { request, response } = exchange;
    return (
        <span className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <span className="font-mono break-all">
                {request !== undefined && <span className="text-accent-ink">{request.method} </span>}
                {requestTargetOf(exchange)}
            </span>
            <StatusBadge status={response.status} note={statusNoteOf(exchange)} appearance={statusAppearanceOf(exchange)} />
        </span>
    );
}

export function ExchangeSubtitle({ exchange }: Readonly<{ exchange: ExchangeEvent }>) {
    const backend = backendOf(exchange);
    return (
        <>
            {formatDayAndTime(exchange.startedAt, new Date())} · {describeDuration(exchange)}
            {backend !== undefined && (
                <>
                    {" · backend "}
                    <code className="text-code text-ink">{backend}</code>
                </>
            )}
        </>
    );
}

function describeDuration(exchange: ExchangeEvent): string {
    const duration = formatExchangeDuration(exchange);
    return exchange.timings.totalMs === undefined ? duration : `durou ${duration}`;
}
