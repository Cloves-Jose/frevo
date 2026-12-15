// Um número em [0, 1), como o Math.random. Injetado, como o relógio, para os testes não dependerem do acaso.
export type Random = () => number;

export const SYSTEM_RANDOM: Random = Math.random;
