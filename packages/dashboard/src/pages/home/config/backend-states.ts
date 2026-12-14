import { BACKEND_STATE, type BackendState } from "@frevo/events";

export interface BackendStateBadge {
    label: string;
    classes: string;
}

// O selo de cada estado: o texto diz o estado, e a cor só reforça (status nunca só por cor).
export const BACKEND_STATE_BADGES: Record<BackendState, BackendStateBadge> = {
    [BACKEND_STATE.UP]: { label: "Ativo", classes: "bg-success-bg text-success" },
    [BACKEND_STATE.DOWN]: { label: "Inativo", classes: "bg-danger-bg text-danger" },
};
