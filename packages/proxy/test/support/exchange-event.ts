import {
  EXCHANGE_KIND,
  EXCHANGE_PHASE,
  FAILED_HOP,
  FRAMING,
  PROXY_ERROR,
  RESPONSE_ORIGIN,
  type ExchangeEvent,
  type ExchangePhase,
  type FailedExchange,
} from "@frevo/events";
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
    request: { method: "GET", target: `/${id}`, version: "HTTP/1.1", headers: [["host", "localhost"]], bodyBytes: 0, replayable: true },
    attempts: [],
    response: { status: 200, reason: "OK", origin: RESPONSE_ORIGIN.APPLICATION, headers: [], framing: FRAMING.CONTENT_LENGTH },
    timings: { firstByteMs: 1 },
  };
}

// Uma troca que o frevo respondeu com 502, porque o backend recusou a conexão.
export function buildFailedExchangeEvent(id: string, phase: ExchangePhase = EXCHANGE_PHASE.STARTED): FailedExchange {
  const error = { type: PROXY_ERROR.CONNECTION_REFUSED, origin: RESPONSE_ORIGIN.PROXY, hop: FAILED_HOP.FREVO_BACKEND, status: 502 };
  return { ...buildExchangeEvent(id, phase), error };
}
