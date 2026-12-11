import type { ReactNode } from "react";

import { joinClasses } from "../../lib";
import { CollapsedTooltip } from "./CollapsedTooltip";
import { ICON_SCALE, ItemLabel } from "./ItemLabel";
import { useSidebarExpanded } from "./sidebar-expansion";

export interface SidebarNoteProps {
    icon: ReactNode;
    label: string;
}

// Um aviso no rodapé da sidebar, que não leva a lugar nenhum: o leitor de tela o anuncia quando o texto muda.
export function SidebarNote({ icon, label }: SidebarNoteProps) {
    const expanded = useSidebarExpanded();
    return (
        <CollapsedTooltip label={label}>
            <div role="status" className="relative flex h-15 items-center">
                <span
                    aria-hidden="true"
                    className={joinClasses(
                        "ml-4 flex size-6 shrink-0 items-center justify-center transition-transform duration-300 ease-in-out",
                        expanded ? ICON_SCALE.expanded : ICON_SCALE.collapsed,
                    )}
                >
                    {icon}
                </span>
                <ItemLabel text={label} colorClass="text-sm text-muted-foreground" />
            </div>
        </CollapsedTooltip>
    );
}
