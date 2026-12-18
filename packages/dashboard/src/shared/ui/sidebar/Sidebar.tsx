import { ChevronLeft, ChevronRight } from "lucide-react";
import { useState, type ReactNode } from "react";

import { useMessages } from "../../i18n";
import { joinClasses } from "../../lib";
import { EXPANSION_TRANSITION } from "./ItemLabel";
import { SIDEBAR_MESSAGES } from "./messages";
import { SidebarExpansionContext, useSidebarExpanded } from "./sidebar-expansion";
import { SidebarLink, type SidebarItem } from "./SidebarLink";

export interface SidebarBrand {
    title: string;
    subtitle: string;
}

export interface SidebarProps {
    // O nome do menu para o leitor de tela.
    label: string;
    brand: SidebarBrand;
    items: readonly SidebarItem[];
    footer: ReactNode;
}

interface Widths {
    expanded: string;
    collapsed: string;
}

// A moldura reserva a largura na página, e o painel fica dentro dela, com uma folga em volta.
const FRAME_WIDTHS: Widths = { expanded: "w-67", collapsed: "w-18" };
const PANEL_WIDTHS: Widths = { expanded: "w-55", collapsed: "w-15" };

// O menu lateral, que começa recolhido (só os ícones) e expande pelo botão na borda.
export function Sidebar({ label, brand, items, footer }: SidebarProps) {
    const [expanded, setExpanded] = useState(false);
    return (
        <SidebarExpansionContext value={expanded}>
            <div className={joinClasses("flex h-full items-center justify-center", widthOf(expanded, FRAME_WIDTHS))}>
                <nav
                    aria-label={label}
                    className={joinClasses("relative h-[calc(100%-1rem)] rounded-lg border bg-surface", widthOf(expanded, PANEL_WIDTHS))}
                >
                    <BrandHeader brand={brand} />
                    <ExpansionToggle onToggle={() => setExpanded(!expanded)} />
                    <ItemList items={items} />
                    <hr />
                    {footer}
                </nav>
            </div>
        </SidebarExpansionContext>
    );
}

function widthOf(expanded: boolean, widths: Widths): string {
    return joinClasses(expanded ? widths.expanded : widths.collapsed, "transition-[width] duration-300 ease-in-out");
}

// O nome aparece com a sidebar expandida; recolhida, o topo fica vazio, e o menu começa nos ícones.
function BrandHeader({ brand }: { brand: SidebarBrand }) {
    const expanded = useSidebarExpanded();
    return (
        <div className="flex h-25 w-full flex-col items-center justify-center overflow-hidden">
            <div className={joinClasses("flex w-48 flex-col items-center", expanded ? "opacity-100" : "opacity-0", EXPANSION_TRANSITION)}>
                <h2 className="text-heading-2 text-ink">{brand.title}</h2>
                <span className="text-label text-ink-muted">{brand.subtitle}</span>
            </div>
        </div>
    );
}

function ExpansionToggle({ onToggle }: { onToggle: () => void }) {
    const expanded = useSidebarExpanded();
    const messages = useMessages(SIDEBAR_MESSAGES);
    return (
        <button
            type="button"
            onClick={onToggle}
            aria-expanded={expanded}
            aria-label={expanded ? messages.collapse : messages.expand}
            className="absolute top-20 left-full flex h-5 w-5 -translate-x-1/2 cursor-pointer items-center justify-center rounded-md border border-border-strong bg-surface-raised text-ink"
        >
            {expanded ? <ChevronLeft aria-hidden="true" /> : <ChevronRight aria-hidden="true" />}
        </button>
    );
}

function ItemList({ items }: { items: readonly SidebarItem[] }) {
    return (
        <ul className="flex h-[calc(100%-10rem)] flex-col gap-2 overflow-x-hidden overflow-y-auto pt-5">
            {items.map((item) => (
                <li key={item.path}>
                    <SidebarLink item={item} />
                </li>
            ))}
        </ul>
    );
}
