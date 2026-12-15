import type { ExchangeEvent } from "@frevo/events";

import { Panel } from "../../../shared/ui/panel";
import { summarizeExchange } from "../lib/summary";

export function Summary({ exchange }: Readonly<{ exchange: ExchangeEvent }>) {
    return (
        <Panel title="Resumo">
            <dl className="flex flex-col gap-2">
                {summarizeExchange(exchange).map(({ label, value }) => (
                    <div key={label} className="flex items-baseline justify-between gap-4">
                        <dt className="shrink-0 text-body-sm text-ink-muted">{label}</dt>
                        <dd className="text-right text-code break-all text-ink">{value}</dd>
                    </div>
                ))}
            </dl>
        </Panel>
    );
}
