import type { ExchangeEvent } from "@frevo/events";
import { useVirtualizer } from "@tanstack/react-virtual";
import { ArrowUpToLine } from "lucide-react";
import { useRef } from "react";

import { useMessages } from "../../../shared/i18n";
import { TRAFFIC_PAGE_MESSAGES } from "../i18n";
import { useFollowTop } from "../lib/use-follow-top";
import { ExchangeTable, ROW_HEIGHT_PX, type VisibleRows } from "./ExchangeTable";

// Linhas além das visíveis, em cima e embaixo: a rolagem rápida não mostra um vão antes de o React desenhá-las.
const OVERSCAN_ROWS = 10;
// Abaixo do cabeçalho da tabela, perto de onde as trocas novas aparecem.
const GO_TO_TOP_CLASSES =
    "absolute top-12 right-4 z-20 inline-flex cursor-pointer items-center gap-2 rounded-md bg-accent px-3 py-2 text-body-sm font-medium text-on-accent";

// A tabela numa área que rola por dentro e acompanha as trocas novas, em cima, com o botão de voltar ao topo para quem
// desceu.
// Só as linhas à vista existem no DOM: com 500 trocas, cada troca nova redesenha umas 30 linhas, e não 500.
export function LiveExchanges({ exchanges }: Readonly<{ exchanges: readonly ExchangeEvent[] }>) {
    const messages = useMessages(TRAFFIC_PAGE_MESSAGES).list;
    const areaRef = useRef<HTMLDivElement>(null);
    // Depois da lista virtualizada, que mexe na rolagem ao montar: quem acerta a posição é o seguir o topo.
    const visibleRows = useVisibleRows(exchanges, () => areaRef.current);
    const { following, noteScroll, followAgain } = useFollowTop(areaRef, { rows: exchanges, rowHeightPx: ROW_HEIGHT_PX });
    return (
        <div className="relative min-h-0 flex-1 rounded-lg border bg-surface">
            {/* Focável, para quem usa o teclado rolar a lista pelas setas. Sem a ancoragem do navegador, que desceria a
                rolagem junto com o seguir o topo, e o dobro. */}
            <div
                ref={areaRef}
                onScroll={noteScroll}
                tabIndex={0}
                role="region"
                aria-label={messages.label}
                className="h-full overflow-y-auto rounded-lg scrollbar-panel [overflow-anchor:none]"
            >
                <ExchangeTable total={exchanges.length} rows={visibleRows} />
            </div>
            {following ? null : (
                <button type="button" onClick={followAgain} className={GO_TO_TOP_CLASSES}>
                    <ArrowUpToLine aria-hidden="true" className="size-4" />
                    {messages.goToTop}
                </button>
            )}
        </div>
    );
}

// As linhas à vista pela rolagem da área, e a altura das que ficaram de fora, em cima e embaixo.
function useVisibleRows(exchanges: readonly ExchangeEvent[], getScrollElement: () => HTMLDivElement | null): VisibleRows {
    const virtualizer = useVirtualizer({
        count: exchanges.length,
        getScrollElement,
        estimateSize: () => ROW_HEIGHT_PX,
        overscan: OVERSCAN_ROWS,
        getItemKey: (index) => exchanges[index]?.id ?? index,
    });
    const items = virtualizer.getVirtualItems();
    const lastEnd = items.at(-1)?.end ?? 0;
    return {
        rows: items.flatMap(({ index }) => rowAt(exchanges, index)),
        heightAbove: items[0]?.start ?? 0,
        heightBelow: virtualizer.getTotalSize() - lastEnd,
    };
}

function rowAt(exchanges: readonly ExchangeEvent[], index: number): VisibleRows["rows"] {
    const exchange = exchanges[index];
    return exchange === undefined ? [] : [{ index, exchange }];
}
