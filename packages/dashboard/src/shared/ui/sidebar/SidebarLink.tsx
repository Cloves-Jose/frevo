import type { ReactNode } from "react";
import { NavLink } from "react-router";

import { joinClasses } from "../../lib";
import { CollapsedTooltip } from "./CollapsedTooltip";
import { EXPANSION_TRANSITION, ICON_SCALE, ItemLabel } from "./ItemLabel";
import { useSidebarExpanded } from "./sidebar-expansion";

export interface SidebarItem {
    path: string;
    label: string;
    icon: ReactNode;
}

// Um destino do menu. O NavLink marca o da rota atual com aria-current="page"; o "/" só vale na própria raiz.
export function SidebarLink({ item }: { item: SidebarItem }) {
    return (
        <CollapsedTooltip label={item.label}>
            <NavLink to={item.path} className={joinClasses("group relative ml-2 flex h-10 items-center", EXPANSION_TRANSITION)}>
                {({ isActive }) => <LinkContent item={item} active={isActive} />}
            </NavLink>
        </CollapsedTooltip>
    );
}

function LinkContent({ item, active }: { item: SidebarItem; active: boolean }) {
    const expanded = useSidebarExpanded();
    const color = textColorOf(active);
    return (
        <span
            className={joinClasses(
                "flex h-full w-full items-center overflow-hidden",
                expanded ? "justify-start pl-2" : "justify-center pl-0",
                active ? "rounded-s-lg bg-primary/35 backdrop-blur-sm" : "hover:rounded-s-lg hover:bg-accent/35 hover:backdrop-blur-sm",
                EXPANSION_TRANSITION,
            )}
        >
            <LinkIcon icon={item.icon} colorClass={color} />
            <ItemLabel text={item.label} colorClass={color} />
            <ActiveBar active={active} />
        </span>
    );
}

function textColorOf(active: boolean): string {
    return active ? "text-primary" : "text-muted-foreground group-hover:text-accent-foreground";
}

function LinkIcon({ icon, colorClass }: { icon: ReactNode; colorClass: string }) {
    const expanded = useSidebarExpanded();
    return (
        <span
            aria-hidden="true"
            className={joinClasses(
                "relative z-10 transition-transform duration-300 ease-in-out",
                expanded ? ICON_SCALE.expanded : ICON_SCALE.collapsed,
                colorClass,
            )}
        >
            {icon}
        </span>
    );
}

// A barra na borda direita: acesa no item ativo, e esmaecida no item sob o mouse.
function ActiveBar({ active }: { active: boolean }) {
    return (
        <span
            aria-hidden="true"
            className={joinClasses(
                "absolute top-0 right-0 h-full w-1 transition-opacity duration-200 ease-in-out",
                active ? "bg-primary opacity-100" : "bg-primary/40 opacity-0 group-hover:opacity-100",
            )}
        />
    );
}
