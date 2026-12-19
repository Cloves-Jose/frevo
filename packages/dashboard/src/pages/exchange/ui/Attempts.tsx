import { CONNECTION_USE, type Attempt } from "@frevo/events";

import { useLocale, useMessages } from "../../../shared/i18n";
import { formatDuration } from "../../../shared/lib";
import { Panel } from "../../../shared/ui/panel";
import { outcomeLabelOf } from "../config/attempt-outcomes";
import { EXCHANGE_MESSAGES } from "../i18n";

// Os backends que o frevo procurou, na ordem: quando a conexão nem abre, a requisição vai para o próximo de pé.
export function Attempts({ attempts }: Readonly<{ attempts: readonly Attempt[] }>) {
    const locale = useLocale();
    const messages = useMessages(EXCHANGE_MESSAGES).attempts;
    return (
        <Panel title={messages.title}>
            <ol className="flex list-inside list-decimal flex-col gap-2 text-body-sm text-ink-muted">
                {attempts.map((attempt, index) => (
                    // A lista não muda de ordem, e o mesmo backend pode aparecer duas vezes: a posição é a identidade.
                    <li key={index}>
                        <code className="text-code text-ink">{attempt.backend}</code> {outcomeLabelOf(attempt, locale)}
                        <AttemptConnection attempt={attempt} />
                    </li>
                ))}
            </ol>
            <p className="pt-3 text-body-sm text-ink-muted">{messages.note}</p>
        </Panel>
    );
}

function AttemptConnection({ attempt: { connection, connectMs } }: Readonly<{ attempt: Attempt }>) {
    const locale = useLocale();
    const { connectedIn, reusedConnection } = useMessages(EXCHANGE_MESSAGES).attempts;
    if (connectMs === undefined) return null;
    return ` · ${connection === CONNECTION_USE.REUSED ? reusedConnection : connectedIn(formatDuration(connectMs, locale))}`;
}
