import type { ReactElement } from "react";

import { Tooltip } from "../tooltip";
import { useSidebarExpanded } from "./sidebar-expansion";

interface CollapsedTooltipProps {
    label: string;
    children: ReactElement;
}

// Recolhida, a sidebar só mostra o ícone: o rótulo aparece ao lado, num tooltip. Expandida, ele já está à vista.
export function CollapsedTooltip({ label, children }: CollapsedTooltipProps) {
    const expanded = useSidebarExpanded();
    if (expanded) return children;
    return (
        <Tooltip label={label} side="right">
            {children}
        </Tooltip>
    );
}
