import { setTimeout as waitFor } from "node:timers/promises";

// Uma pausa em milissegundos. Injetada, para os testes conferirem quanto se esperou sem esperar de verdade.
export type Wait = (ms: number) => Promise<void>;

export const TIMER_WAIT: Wait = (ms) => waitFor(ms);
