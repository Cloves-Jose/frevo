import { useLayoutEffect, useRef, useState, type RefObject } from "react";

import { countRowsAddedAbove, type KeyedRow } from "./rows-added-above";
import { isScrolledToTop, scrollDownBy, scrollToTop } from "./scroll-top";

// Acompanhar o topo de uma lista que cresce em cima: enquanto a pessoa está no topo, cada novidade aparece nele; quando
// ela desce para ler, as linhas à vista não saem do lugar com as que chegam, até ela voltar ao topo.
export interface FollowTop {
    following: boolean;
    // Chamado a cada rolagem: a pessoa que chegou ao topo volta a seguir, e a que saiu dele para.
    noteScroll(): void;
    followAgain(): void;
}

// As linhas de altura fixa, para saber quanto desce a rolagem por linha que entrou em cima.
export interface FollowedRows {
    rows: readonly KeyedRow[];
    rowHeightPx: number;
}

export function useFollowTop(areaRef: RefObject<HTMLElement | null>, { rows, rowHeightPx }: FollowedRows): FollowTop {
    const [following, setFollowing] = useState(true);
    const previousFirstId = useRef<string | undefined>(undefined);
    // Antes da pintura, para as linhas à vista não aparecerem um instante fora do lugar.
    useLayoutEffect(() => {
        const added = countRowsAddedAbove(rows, previousFirstId.current);
        previousFirstId.current = rows[0]?.id;
        if (following) return scrollToTop(areaRef.current);
        scrollDownBy(areaRef.current, added * rowHeightPx);
    }, [areaRef, rows, rowHeightPx, following]);
    return {
        following,
        noteScroll: () => setFollowing(isScrolledToTop(areaRef.current)),
        followAgain: () => setFollowing(true),
    };
}
