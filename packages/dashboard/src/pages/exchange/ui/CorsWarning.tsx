import type { CorsBlock } from "../../../entities/traffic";
import { useLocale, useMessages } from "../../../shared/i18n";
import { mdnCorsUrl } from "../../../shared/lib";
import { Panel } from "../../../shared/ui/panel";
import { explainCorsBlock } from "../config/cors-explanations";
import { EXCHANGE_MESSAGES } from "../i18n";
import { WhatToDo } from "./WhatToDo";

// O bloqueio acontece no navegador, depois que a resposta chegou: para o frevo e para o backend, a troca deu certo.
export function CorsWarning({ block }: Readonly<{ block: CorsBlock }>) {
    const locale = useLocale();
    const { cors } = useMessages(EXCHANGE_MESSAGES);
    const { whatHappened, whatToDo } = explainCorsBlock(block, locale);
    return (
        <Panel title={cors.title}>
            <div className="flex flex-col gap-2 rounded-lg bg-surface-raised p-4 text-body wrap-anywhere text-ink">
                <p className="text-body-sm font-semibold">{cors.blocked(<code className="text-code">{block.origin}</code>)}</p>
                <p>{whatHappened}</p>
                <WhatToDo>{whatToDo}</WhatToDo>
                <p className="text-body-sm text-ink-muted">{cors.note}</p>
                <a href={mdnCorsUrl(locale)} target="_blank" rel="noreferrer" className="w-fit text-body-sm text-accent-ink underline">
                    {cors.learnMore}
                </a>
            </div>
        </Panel>
    );
}
