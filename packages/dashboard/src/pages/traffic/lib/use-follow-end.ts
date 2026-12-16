import { useLayoutEffect, useState, type RefObject } from "react";

import { isScrolledToEnd, scrollToEnd } from "./scroll-end";

// Acompanhar o fim de uma lista que cresce embaixo: enquanto a pessoa está no fim, cada novidade leva a rolagem até ela;
// quando ela sobe para ler, a lista para de se mexer sob os olhos dela, até ela voltar ao fim.
export interface FollowEnd {
    following: boolean;
    // Chamado a cada rolagem: a pessoa que chegou ao fim volta a seguir, e a que saiu dele para.
    noteScroll(): void;
    followAgain(): void;
}

export function useFollowEnd(areaRef: RefObject<HTMLElement | null>, content: unknown): FollowEnd {
    const [following, setFollowing] = useState(true);
    // Antes da pintura, para a linha nova não aparecer um instante fora do lugar.
    useLayoutEffect(() => {
        if (following) scrollToEnd(areaRef.current);
    }, [areaRef, content, following]);
    return {
        following,
        noteScroll: () => setFollowing(isScrolledToEnd(areaRef.current)),
        followAgain: () => setFollowing(true),
    };
}
