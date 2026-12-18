import type { ExchangeEvent } from "@frevo/events";

import { useMessages } from "../../../shared/i18n";
import { joinClasses } from "../../../shared/lib";
import { StatusBadge } from "../../../shared/ui/status-badge";
import { describeTags } from "../config/status-tags";
import { TRAFFIC_PAGE_MESSAGES } from "../i18n";

const TAG_CLASSES = "inline-flex items-center gap-1 rounded-sm px-2 py-0.5 text-code-sm whitespace-nowrap";

// O status com o ícone da classe e, ao lado, um selo para cada coisa que o código sozinho não diz.
export function StatusCell({ exchange }: Readonly<{ exchange: ExchangeEvent }>) {
    const { tags } = useMessages(TRAFFIC_PAGE_MESSAGES);
    return (
        <div className="flex items-center gap-2">
            <StatusBadge status={exchange.response.status} />
            {describeTags(exchange, tags).map(({ label, classes }) => (
                <span key={label} className={joinClasses(TAG_CLASSES, classes)}>
                    {label}
                </span>
            ))}
        </div>
    );
}
