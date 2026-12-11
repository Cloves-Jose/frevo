import { createContext, useContext } from "react";

// Se a sidebar está expandida (ícones e rótulos) ou recolhida (só os ícones), para cada parte se desenhar de acordo.
export const SidebarExpansionContext = createContext(false);

export function useSidebarExpanded(): boolean {
    return useContext(SidebarExpansionContext);
}
