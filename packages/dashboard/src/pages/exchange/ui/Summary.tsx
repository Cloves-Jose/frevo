import type { ExchangeEvent } from "@frevo/events";

import { useLocale, useMessages } from "../../../shared/i18n";
import { Panel } from "../../../shared/ui/panel";
import { EXCHANGE_MESSAGES } from "../i18n";
import { summarizeExchange } from "../lib/summary";

export function Summary({ exchange }: Readonly<{ exchange: ExchangeEvent }>) {
    const locale = useLocale();
    const { title } = useMessages(EXCHANGE_MESSAGES).summary;
    return (
        <Panel title={title}>
            <dl className="flex flex-col gap-2">
                {summarizeExchange(exchange, locale).map(({ label, value }) => (
                    <div key={label} className="flex items-baseline justify-between gap-4">
                        <dt className="shrink-0 text-body-sm text-ink-muted">{label}</dt>
                        <dd className="text-right text-code break-all text-ink">{value}</dd>
                    </div>
                ))}
            </dl>
        </Panel>
    );
}
