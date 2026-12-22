import type { ExchangeEvent } from "@frevo/events";
import { Link } from "react-router";

import { formatExchangeDuration, requestTargetOf } from "../../../entities/traffic";
import { exchangePathOf } from "../../../shared/config";
import { useLocale, useMessages } from "../../../shared/i18n";
import { formatDayAndTime } from "../../../shared/lib";
import { StatusBadge } from "../../../shared/ui/status-badge";
import { statusAppearanceOf, statusNoteOf } from "../config/status-notes";
import { EXCHANGE_MESSAGES } from "../i18n";
import { backendOf } from "../lib/summary";

// O método e o caminho ou, numa recusa, a primeira linha como chegou; ao lado, o status no selo.
export function ExchangeTitle({ exchange }: Readonly<{ exchange: ExchangeEvent }>) {
    const locale = useLocale();
    const { request, response } = exchange;
    return (
        <span className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <span className="font-mono break-all">
                {request !== undefined && <span className="text-accent-ink">{request.method} </span>}
                {requestTargetOf(exchange, locale)}
            </span>
            <StatusBadge status={response.status} note={statusNoteOf(exchange, locale)} appearance={statusAppearanceOf(exchange)} />
        </span>
    );
}

export function ExchangeSubtitle({ exchange }: Readonly<{ exchange: ExchangeEvent }>) {
    const locale = useLocale();
    const { page } = useMessages(EXCHANGE_MESSAGES);
    const { startedAt, timings, replayOf } = exchange;
    const duration = formatExchangeDuration(exchange, locale);
    const backend = backendOf(exchange);
    return (
        <>
            {formatDayAndTime({ isoTime: startedAt, now: new Date() }, locale)} ·{" "}
            {timings.totalMs === undefined ? duration : page.lasted(duration)}
            {backend !== undefined && (
                <>
                    {` · ${page.backend} `}
                    <code className="text-code text-ink">{backend}</code>
                </>
            )}
            {replayOf !== undefined && (
                <>
                    {" · "}
                    <Link to={exchangePathOf(replayOf)} className="text-accent-ink underline">
                        {page.replayOf(replayOf)}
                    </Link>
                </>
            )}
        </>
    );
}
