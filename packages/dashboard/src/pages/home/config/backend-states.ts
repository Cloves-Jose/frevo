import { BACKEND_STATE, type BackendState } from "@frevo/events";

// As cores do selo de cada estado: só reforçam, e quem diz o estado é o texto (status nunca só por cor).
export const BACKEND_STATE_CLASSES: Readonly<Record<BackendState, string>> = {
    [BACKEND_STATE.UP]: "bg-success-bg text-success",
    [BACKEND_STATE.DOWN]: "bg-danger-bg text-danger",
};
