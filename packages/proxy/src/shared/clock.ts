import { performance } from "node:perf_hooks";

// Milissegundos de um relógio que só anda para frente. O relógio de parede (Date.now) pode voltar num ajuste do NTP,
// o que faria uma duração sair negativa, ou um balde de fichas travar até ele alcançar o horário antigo.
export type Clock = () => number;

export const MONOTONIC_CLOCK: Clock = () => performance.now();
