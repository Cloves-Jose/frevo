import { EXCHANGE_KIND, type ExchangeKind } from "@frevo/events";

// O nome de cada tipo de troca, como as telas o mostram.
export const EXCHANGE_KIND_LABELS: Readonly<Record<ExchangeKind, string>> = {
    [EXCHANGE_KIND.HTTP]: "HTTP",
    [EXCHANGE_KIND.STREAM]: "Stream",
    [EXCHANGE_KIND.WEBSOCKET]: "WebSocket",
};
