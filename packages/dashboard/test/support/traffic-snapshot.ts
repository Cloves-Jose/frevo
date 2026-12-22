import {
  BACKEND_STATE,
  EXCHANGE_KIND,
  EXCHANGE_PHASE,
  FAILED_HOP,
  FRAMING,
  PROXY_ERROR,
  RESPONSE_ORIGIN,
  type BackendStatus,
  type ExchangeEvent,
  type ExchangePhase,
  type FailedExchange,
  type MetricsSample,
  type TrafficSnapshot,
} from "@frevo/events";

const STARTED_AT = "2026-12-10T14:03:12.481Z";

// Uma troca plausível, só com o que o painel precisa distinguir: o id e a fase.
export function buildExchange(id: string, phase: ExchangePhase = EXCHANGE_PHASE.STARTED): ExchangeEvent {
  return {
    id,
    requestId: `request-${id}`,
    phase,
    kind: EXCHANGE_KIND.HTTP,
    startedAt: STARTED_AT,
    client: { address: "127.0.0.1" },
    request: { method: "GET", target: `/${id}`, version: "HTTP/1.1", headers: [], bodyBytes: 0, replayable: true },
    attempts: [],
    response: { status: 200, reason: "OK", origin: RESPONSE_ORIGIN.BACKEND, headers: [], framing: FRAMING.CONTENT_LENGTH },
    timings: { firstByteMs: 1 },
  };
}

// Uma troca que o frevo respondeu com 502, porque o backend recusou a conexão.
export function buildFailedExchange(id: string): FailedExchange {
  const error = { type: PROXY_ERROR.CONNECTION_REFUSED, origin: RESPONSE_ORIGIN.PROXY, hop: FAILED_HOP.FREVO_BACKEND, status: 502 };
  return { ...buildExchange(id), error };
}

export function buildBackend(address: string, overrides: Partial<BackendStatus> = {}): BackendStatus {
  return { address, state: BACKEND_STATE.UP, since: STARTED_AT, inFlight: 0, routes: ["/"], ...overrides };
}

export function buildMetrics(requestsPerSecond = 0): MetricsSample {
  return {
    at: STARTED_AT,
    requestsPerSecond,
    latencyMs: { p50: 0, p95: 0 },
    errors: { backend: 0, proxy: 0, application: 0, connection: 0 },
    openConnections: 0,
    openStreams: 0,
    openTunnels: 0,
    inFlightByBackend: {},
  };
}

// O snapshot de um proxy com um backend, sem tráfego ainda; o teste troca o que lhe interessa.
export function buildSnapshot(overrides: Partial<TrafficSnapshot> = {}): TrafficSnapshot {
  return {
    config: {
      mode: "proxy",
      limits: { requestHeadBytes: 16_384, requestBodyBytes: 1_048_576 },
      methods: ["GET", "HEAD", "POST", "PUT", "DELETE", "PATCH", "OPTIONS"],
    },
    backends: [buildBackend("localhost:3000")],
    metrics: buildMetrics(),
    exchanges: [],
    lastEventId: "0",
    ...overrides,
  };
}
