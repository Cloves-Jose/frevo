import type { TrafficSnapshot } from "@frevo/events";
import { vi } from "vitest";

import { TrafficConnection } from "../../src/entities/traffic";
import { createDashboardApi } from "../../src/shared/api";
import { EventSources } from "./fake-event-source";
import { buildExchange, buildSnapshot } from "./traffic-snapshot";

export const FIRST_SNAPSHOT = buildSnapshot({ exchanges: [buildExchange("1")], lastEventId: "5" });

// O servidor do dashboard visto pela conexão: snapshots que o teste enfileira e o stream pelo EventSource falso.
export class FakeDashboard {
  readonly sources = new EventSources();
  readonly fetchSnapshot = vi.fn<() => Promise<TrafficSnapshot>>(async () => FIRST_SNAPSHOT);
  readonly connection = new TrafficConnection({
    fetchSnapshot: this.fetchSnapshot,
    openStream: createDashboardApi({ fetch: () => Promise.reject(new Error("sem fetch")), openEventSource: this.sources.open }).openStream,
  });

  respondNext(snapshot: TrafficSnapshot): void {
    this.fetchSnapshot.mockResolvedValueOnce(snapshot);
  }

  failNext(): void {
    this.fetchSnapshot.mockRejectedValueOnce(new Error("frevo fora do ar"));
  }

  stream() {
    return this.sources.latest();
  }

  state() {
    return this.connection.getState();
  }
}
