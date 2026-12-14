import { useLayoutEffect, useRef, useState, type RefObject } from "react";

import { isScrolledToEnd, scrollToEnd } from "./scroll-end";

// Acompanhar o fim de uma lista que cresce embaixo: enquanto a pessoa está no fim, cada novidade leva a rolagem até ela;
// quando ela sobe para ler, a lista para de se mexer sob os olhos dela, até ela voltar ao fim.
export interface FollowEnd {
    areaRef: RefObject<HTMLDivElement | null>;
    following: boolean;
    // Chamado a cada rolagem: a pessoa que chegou ao fim volta a seguir, e a que saiu dele para.
    noteScroll(): void;
    followAgain(): void;
}

export function useFollowEnd(content: unknown): FollowEnd {
    const areaRef = useRef<HTMLDivElement>(null);
    const [following, setFollowing] = useState(true);
    // Antes da pintura, para a linha nova não aparecer um instante fora do lugar.
    useLayoutEffect(() => {
        if (following) scrollToEnd(areaRef.current);
    }, [content, following]);
    return {
        areaRef,
        following,
        noteScroll: () => setFollowing(isScrolledToEnd(areaRef.current)),
        followAgain: () => setFollowing(true),
    };
}
