import type { ReceivedRequest } from "@frevo/events";

import { useLocale, useMessages } from "../../../shared/i18n";
import { formatBytes } from "../../../shared/lib";
import { Panel } from "../../../shared/ui/panel";
import { EXCHANGE_MESSAGES } from "../i18n";

// Numa recusa da conexão, o frevo não chegou a entender a requisição: no lugar dos cabeçalhos, o que tinha chegado.
export function ReceivedLine({ received }: Readonly<{ received: ReceivedRequest }>) {
    const locale = useLocale();
    const messages = useMessages(EXCHANGE_MESSAGES).received;
    return (
        <Panel title={messages.title} aside={messages.total(formatBytes(received.bytes, locale))}>
            <pre className="rounded-lg bg-surface-raised p-4 text-code break-all whitespace-pre-wrap text-ink">
                {received.firstLine || messages.noLine}
            </pre>
            <p className="pt-3 text-body-sm text-ink-muted">{messages.note}</p>
        </Panel>
    );
}
