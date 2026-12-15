import { useState } from "react";

import { isSensitiveHeader } from "../lib/sensitive-headers";

// Quais cabeçalhos sensíveis a pessoa pediu para ver. Vale para a tela inteira (a requisição, as respostas e o comando
// curl), e some com ela: nada fica guardado.
export interface HeaderVisibility {
    isHidden(name: string): boolean;
    toggle(name: string): void;
}

const NOTHING_REVEALED: ReadonlySet<string> = new Set();

export function useRevealedHeaders(): HeaderVisibility {
    const [revealed, setRevealed] = useState(NOTHING_REVEALED);
    return {
        isHidden: (name) => isSensitiveHeader(name) && !revealed.has(name),
        toggle: (name) => setRevealed((names) => withToggled(names, name)),
    };
}

function withToggled(names: ReadonlySet<string>, name: string): ReadonlySet<string> {
    return names.has(name) ? new Set([...names].filter((other) => other !== name)) : new Set([...names, name]);
}
