import * as TooltipPrimitive from "@radix-ui/react-tooltip";
import type { ReactElement } from "react";

export type TooltipSide = TooltipPrimitive.TooltipContentProps["side"];

export interface TooltipProps {
    label: string;
    side?: TooltipSide;
    // O elemento que mostra o tooltip: ele recebe os eventos e a referência do Radix, então precisa repassá-los ao DOM.
    children: ReactElement;
}

const CONTENT_CLASSES = [
    "z-50 w-fit rounded-md bg-primary px-3 py-1.5 text-xs text-balance text-primary-foreground",
    "animate-in fade-in-0 zoom-in-95",
    "data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-95",
    "data-[side=bottom]:slide-in-from-top-2 data-[side=left]:slide-in-from-right-2",
    "data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2",
].join(" ");

// O texto curto que aparece ao passar o mouse ou ao focar o elemento, sem atraso. O Radix cuida do foco, do Esc e
// de ligar o texto ao elemento para o leitor de tela.
export function Tooltip({ label, side = "top", children }: TooltipProps) {
    return (
        <TooltipPrimitive.Provider delayDuration={0}>
            <TooltipPrimitive.Root>
                <TooltipPrimitive.Trigger asChild>{children}</TooltipPrimitive.Trigger>
                <TooltipPrimitive.Portal>
                    <TooltipPrimitive.Content side={side} className={CONTENT_CLASSES}>
                        {label}
                        <TooltipPrimitive.Arrow className="fill-primary" />
                    </TooltipPrimitive.Content>
                </TooltipPrimitive.Portal>
            </TooltipPrimitive.Root>
        </TooltipPrimitive.Provider>
    );
}
