import { DASHBOARD_PATH } from "@frevo/events";
import { Download, Eraser, Pause, Play } from "lucide-react";

import { useMessages } from "../../../shared/i18n";
import { joinClasses } from "../../../shared/lib";
import { TRAFFIC_PAGE_MESSAGES } from "../i18n";
import type { LiveList } from "../model/use-live-list";

const BUTTON_CLASSES =
    "inline-flex cursor-pointer items-center gap-2 rounded-md px-3 py-2 text-body-sm font-medium disabled:cursor-not-allowed disabled:opacity-50";
const SECONDARY_BUTTON_CLASSES = joinClasses(BUTTON_CLASSES, "border border-border-strong bg-surface text-ink hover:bg-surface-raised");
const PRIMARY_BUTTON_CLASSES = joinClasses(BUTTON_CLASSES, "bg-accent text-on-accent");
const ICON_CLASSES = "size-4";

// Exportar baixa o que o servidor guarda (JSON Lines); limpar e pausar mexem só na lista desta tela. O canto direito
// fica livre para o idioma e a troca de tema, fixos por cima da moldura.
export function TrafficActions({ list }: Readonly<{ list: LiveList }>) {
    const { actions } = useMessages(TRAFFIC_PAGE_MESSAGES);
    return (
        <div className="mr-22 flex shrink-0 items-center gap-2">
            <a href={DASHBOARD_PATH.TRAFFIC_EXPORT} download className={SECONDARY_BUTTON_CLASSES}>
                <Download aria-hidden="true" className={ICON_CLASSES} />
                {actions.export}
            </a>
            <button type="button" onClick={list.clear} disabled={list.exchanges.length === 0} className={SECONDARY_BUTTON_CLASSES}>
                <Eraser aria-hidden="true" className={ICON_CLASSES} />
                {actions.clear}
            </button>
            <PauseButton list={list} />
        </div>
    );
}

// O nome diz o que o clique faz, como na troca de tema: pausar a lista que corre, ou retomar a pausada.
function PauseButton({ list }: Readonly<{ list: LiveList }>) {
    const { actions } = useMessages(TRAFFIC_PAGE_MESSAGES);
    if (list.paused) {
        return (
            <button type="button" onClick={list.resume} className={PRIMARY_BUTTON_CLASSES}>
                <Play aria-hidden="true" className={ICON_CLASSES} />
                {actions.resume}
            </button>
        );
    }
    return (
        <button type="button" onClick={list.pause} className={PRIMARY_BUTTON_CLASSES}>
            <Pause aria-hidden="true" className={ICON_CLASSES} />
            {actions.pause}
        </button>
    );
}
