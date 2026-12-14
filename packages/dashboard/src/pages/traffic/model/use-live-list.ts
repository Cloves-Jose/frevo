import type { ExchangeEvent } from "@frevo/events";
import { useMemo, useState } from "react";

import { countUnseen, idsOf, NO_EXCHANGES, NOTHING_HIDDEN, withoutHidden } from "./live-list";

// A lista como a pessoa a vê: ao vivo ou pausada, sem o que ela limpou. Tudo só no navegador: a conexão continua
// recebendo, e um recarregamento da página traz de volta o que o servidor guarda.
export interface LiveList {
    exchanges: readonly ExchangeEvent[];
    paused: boolean;
    arrivedSincePause: number;
    pause(): void;
    resume(): void;
    clear(): void;
}

export function useLiveList(live: readonly ExchangeEvent[]): LiveList {
    const [frozen, setFrozen] = useState<readonly ExchangeEvent[] | undefined>(undefined);
    const [hiddenIds, setHiddenIds] = useState(NOTHING_HIDDEN);
    // A lista pausada não muda: os ids dela são calculados uma vez por pausa, e não a cada troca nova.
    const frozenIds = useMemo(() => idsOf(frozen ?? NO_EXCHANGES), [frozen]);
    return {
        exchanges: withoutHidden(frozen ?? live, hiddenIds),
        paused: frozen !== undefined,
        arrivedSincePause: frozen === undefined ? 0 : countUnseen(live, frozenIds, hiddenIds),
        pause: () => setFrozen(live),
        resume: () => setFrozen(undefined),
        // Pausada, a lista pode ter trocas que a ao vivo já descartou: as duas saem da tela.
        clear: () => setHiddenIds(idsOf(live, frozen ?? NO_EXCHANGES)),
    };
}
