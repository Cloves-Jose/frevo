import { BACKEND_STATE, FREVO_MODE, type BackendStatus, type DashboardConfiguration, type MetricsSample } from "@frevo/events";
import { NO_BACKENDS, type BackendSource, type DashboardSources } from "../../src/dashboard/dashboard-sources.js";
import type { TrafficHub } from "../../src/dashboard/traffic-hub.js";
import { TrafficMetrics } from "../../src/dashboard/traffic-metrics.js";
import { REPLAY_RESULT } from "../../src/traffic/replay.js";
import { ManualClock } from "./manual-clock.js";
import { STARTED_AT } from "./traffic.js";

export const APPLICATION_CONFIGURATION: DashboardConfiguration = {
  mode: FREVO_MODE.APPLICATION,
  limits: { requestHeadBytes: 16_384, requestBodyBytes: 1_048_576 },
  methods: ["GET", "HEAD", "POST", "PUT", "DELETE", "PATCH", "OPTIONS"],
};

// O que o painel lê, com valores fixos: sem backends, sem conexões e com o relógio parado.
export function sourcesFor(traffic: TrafficHub, overrides: Partial<DashboardSources> = {}): DashboardSources {
  return {
    traffic,
    metrics: new TrafficMetrics(new ManualClock().read),
    backends: NO_BACKENDS,
    openConnections: () => 0,
    configuration: APPLICATION_CONFIGURATION,
    wallClock: () => STARTED_AT,
    replay: () => ({ kind: REPLAY_RESULT.MISSING }),
    ...overrides,
  };
}

export function buildBackendStatus(address: string, overrides: Partial<BackendStatus> = {}): BackendStatus {
  return { address, state: BACKEND_STATE.UP, since: STARTED_AT.toISOString(), inFlight: 0, routes: ["/"], ...overrides };
}

// Backends fixos, que avisam as transições quando o teste manda.
export class FakeBackends implements BackendSource {
  private readonly listeners: ((status: BackendStatus) => void)[] = [];

  constructor(private readonly statuses: BackendStatus[]) {}

  listStatuses(): BackendStatus[] {
    return this.statuses;
  }

  watch(listener: (status: BackendStatus) => void): void {
    this.listeners.push(listener);
  }

  announce(status: BackendStatus): void {
    this.listeners.forEach((listener) => listener(status));
  }
}

export function buildMetricsSample(overrides: Partial<MetricsSample> = {}): MetricsSample {
  return {
    at: STARTED_AT.toISOString(),
    requestsPerSecond: 0,
    errors: { backend: 0, proxy: 0, application: 0, connection: 0 },
    openConnections: 0,
    openStreams: 0,
    openTunnels: 0,
    inFlightByBackend: {},
    ...overrides,
  };
}
