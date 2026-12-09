import { EXCHANGE_KIND, EXCHANGE_PHASE, FRAMING, RESPONSE_ORIGIN, type ExchangeEvent, type ExchangePhase } from "@frevo/events";
import { STARTED_AT } from "./traffic.js";

// Um evento completo e plausível, sem passar pela coleta, para testar quem os consome.
export function buildExchangeEvent(id: string, phase: ExchangePhase = EXCHANGE_PHASE.STARTED): ExchangeEvent {
  return {
    id,
    requestId: `request-${id}`,
    phase,
    kind: EXCHANGE_KIND.HTTP,
    startedAt: STARTED_AT.toISOString(),
    client: { address: "127.0.0.1" },
    request: { method: "GET", target: `/${id}`, version: "HTTP/1.1", headers: [["host", "localhost"]], bodyBytes: 0 },
    attempts: [],
    response: { status: 200, reason: "OK", origin: RESPONSE_ORIGIN.APPLICATION, headers: [], framing: FRAMING.CONTENT_LENGTH },
    timings: { firstByteMs: 1 },
  };
}
