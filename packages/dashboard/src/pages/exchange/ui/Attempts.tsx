import type { Attempt } from "@frevo/events";

import { formatDuration } from "../../../shared/lib";
import { Panel } from "../../../shared/ui/panel";
import { outcomeLabelOf } from "../config/attempt-outcomes";

// Os backends que o frevo procurou, na ordem: quando a conexão nem abre, a requisição vai para o próximo de pé.
export function Attempts({ attempts }: Readonly<{ attempts: readonly Attempt[] }>) {
    return (
        <Panel title="Tentativas">
            <ol className="flex list-inside list-decimal flex-col gap-2 text-body-sm text-ink-muted">
                {attempts.map((attempt, index) => (
                    // A lista não muda de ordem, e o mesmo backend pode aparecer duas vezes: a posição é a identidade.
                    <li key={index}>
                        <code className="text-code text-ink">{attempt.backend}</code> {outcomeLabelOf(attempt)}
                        {attempt.connectMs !== undefined && ` · conexão aberta em ${formatDuration(attempt.connectMs)}`}
                    </li>
                ))}
            </ol>
            <p className="pt-3 text-body-sm text-ink-muted">
                Quando a conexão nem abre, o frevo tira o backend do rodízio e tenta o próximo.
            </p>
        </Panel>
    );
}
