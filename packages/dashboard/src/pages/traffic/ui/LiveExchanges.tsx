import type { ExchangeEvent } from "@frevo/events";
import { ArrowDownToLine } from "lucide-react";

import { useFollowEnd } from "../lib/use-follow-end";
import { ExchangeTable } from "./ExchangeTable";

const GO_TO_END_CLASSES =
    "absolute right-4 bottom-4 z-20 inline-flex cursor-pointer items-center gap-2 rounded-md bg-accent px-3 py-2 text-body-sm font-medium text-on-accent";

// A tabela numa área que rola por dentro e acompanha as trocas novas, com o botão de voltar ao fim para quem subiu.
export function LiveExchanges({ exchanges }: Readonly<{ exchanges: readonly ExchangeEvent[] }>) {
    const { areaRef, following, noteScroll, followAgain } = useFollowEnd(exchanges);
    return (
        <div className="relative min-h-0 flex-1 rounded-lg border bg-surface">
            {/* Focável, para quem usa o teclado rolar a lista pelas setas. */}
            <div
                ref={areaRef}
                onScroll={noteScroll}
                tabIndex={0}
                role="region"
                aria-label="Lista de trocas"
                className="h-full overflow-y-auto rounded-lg scrollbar-panel"
            >
                <ExchangeTable exchanges={exchanges} />
            </div>
            {following ? null : (
                <button type="button" onClick={followAgain} className={GO_TO_END_CLASSES}>
                    <ArrowDownToLine aria-hidden="true" className="size-4" />
                    Ir para o fim
                </button>
            )}
        </div>
    );
}
