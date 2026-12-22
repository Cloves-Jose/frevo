import type { TrafficSnapshot } from "@frevo/events";
import { vi } from "vitest";

import { TrafficConnection, type NotificationSchedule } from "../../src/entities/traffic";
import { createDashboardApi, REPLAY_OUTCOME, type ReplayOutcome } from "../../src/shared/api";
import { EventSources } from "./fake-event-source";
import { buildExchange, buildSnapshot } from "./traffic-snapshot";

// Sem esperar o quadro: o teste vê a mudança logo depois do evento.
const NOTIFY_AT_ONCE: NotificationSchedule = (notify) => notify();

export const FIRST_SNAPSHOT = buildSnapshot({ exchanges: [buildExchange("1")], lastEventId: "5" });

// O servidor do dashboard visto pela conexão: snapshots que o teste enfileira e o stream pelo EventSource falso.
export class FakeDashboard {
  readonly sources = new EventSources();
  readonly fetchSnapshot = vi.fn<() => Promise<TrafficSnapshot>>(async () => FIRST_SNAPSHOT);
  readonly replayExchange = vi.fn<(exchangeId: string) => Promise<ReplayOutcome>>(async () => ({ kind: REPLAY_OUTCOME.MISSING }));
  readonly connection: TrafficConnection;

  // O teste que confere o agrupamento dos avisos passa o próprio agendamento.
  constructor(scheduleNotification = NOTIFY_AT_ONCE) {
    const { openStream } = createDashboardApi({ fetch: () => Promise.reject(new Error("sem fetch")), openEventSource: this.sources.open });
    this.connection = new TrafficConnection({ fetchSnapshot: this.fetchSnapshot, openStream, replayExchange: this.replayExchange }, scheduleNotification);
  }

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
