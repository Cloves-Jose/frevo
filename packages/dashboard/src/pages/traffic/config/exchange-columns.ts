// As colunas da lista, pelo nome; o título de cada uma fica no i18n.
export const EXCHANGE_COLUMN = {
    TIME: "time",
    METHOD: "method",
    TARGET: "target",
    STATUS: "status",
    BACKEND: "backend",
    DURATION: "duration",
    SIZE: "size",
    KIND: "kind",
} as const;

export type ExchangeColumn = (typeof EXCHANGE_COLUMN)[keyof typeof EXCHANGE_COLUMN];
