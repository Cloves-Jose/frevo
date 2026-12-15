import type { ReceivedRequest } from "@frevo/events";

import { formatBytes } from "../../../shared/lib";
import { Panel } from "../../../shared/ui/panel";

// Numa recusa da conexão, o frevo não chegou a entender a requisição: no lugar dos cabeçalhos, o que tinha chegado.
export function ReceivedLine({ received }: Readonly<{ received: ReceivedRequest }>) {
    return (
        <Panel title="O que chegou do cliente" aside={`${formatBytes(received.bytes)} no total`}>
            <pre className="rounded-lg bg-surface-raised p-4 text-code break-all whitespace-pre-wrap text-ink">
                {received.firstLine || "(nenhuma linha)"}
            </pre>
            <p className="pt-3 text-body-sm text-ink-muted">
                Numa requisição recusada, o frevo guarda só a primeira linha, e não os cabeçalhos.
            </p>
        </Panel>
    );
}
