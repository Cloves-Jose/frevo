import { joinClasses } from "../../lib";
import { useSidebarExpanded } from "./sidebar-expansion";

// A mesma transição para tudo o que muda quando a sidebar expande ou recolhe.
export const EXPANSION_TRANSITION = "transition-all duration-300 ease-in-out";

export const ICON_SCALE = {
    expanded: "mr-2 scale-90",
    collapsed: "mr-0 scale-100",
} as const;

interface ItemLabelProps {
    text: string;
    colorClass: string;
}

// Recolhida, o rótulo encolhe até sumir, mas continua no DOM: é o nome do item para o leitor de tela.
export function ItemLabel({ text, colorClass }: ItemLabelProps) {
    const expanded = useSidebarExpanded();
    return (
        <span
            className={joinClasses(
                "@container relative z-10 min-w-0 flex-1 overflow-hidden whitespace-nowrap",
                expanded ? "max-w-[140px] opacity-100" : "max-w-0 opacity-0",
                colorClass,
                EXPANSION_TRANSITION,
            )}
        >
            <SlidingText text={text} />
        </span>
    );
}

// Um rótulo maior que a sidebar desliza até o fim com o mouse em cima ou com o foco, e volta depois. O deslocamento
// é o que sobra além da largura visível (100cqw, a do rótulo): num rótulo que cabe, ele é zero, e nada se move.
function SlidingText({ text }: { text: string }) {
    return (
        <span
            className={joinClasses(
                "inline-block translate-x-0",
                "group-hover:translate-x-[min(0px,calc(100cqw-100%))]",
                "group-focus-visible:translate-x-[min(0px,calc(100cqw-100%))]",
                "transition-transform duration-[1500ms] ease-in-out motion-reduce:transition-none",
            )}
        >
            {text}
        </span>
    );
}
