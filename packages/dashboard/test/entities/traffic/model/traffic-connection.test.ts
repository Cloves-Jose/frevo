import { STREAM_EVENT, type TrafficSnapshot } from "@frevo/events";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { CONNECTION_STATUS, RESYNC_DELAY_MS, TrafficConnection } from "../../../../src/entities/traffic";
import { createDashboardApi } from "../../../../src/shared/api";
import { EventSources } from "../../../support/fake-event-source";
import { buildExchange, buildMetrics, buildSnapshot } from "../../../support/traffic-snapshot";

const FIRST_SNAPSHOT = buildSnapshot({ exchanges: [buildExchange("1")], lastEventId: "5" });
const RESTARTED_SNAPSHOT = buildSnapshot({ exchanges: [buildExchange("a")], lastEventId: "1" });

// O servidor do dashboard visto pela conexão: snapshots que o teste enfileira e o stream pelo EventSource falso.
class FakeDashboard {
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

// Deixa as promessas resolvidas seguirem, sem andar o relógio.
const settle = () => vi.advanceTimersByTimeAsync(0);

async function startedDashboard(): Promise<FakeDashboard> {
  const dashboard = new FakeDashboard();
  dashboard.connection.start();
  await settle();
  return dashboard;
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("TrafficConnection, ao começar", () => {
  it("está conectando e sem tráfego antes do snapshot", () => {
    expect(new FakeDashboard().state()).toEqual({ connection: CONNECTION_STATUS.CONNECTING });
  });

  it("carrega o snapshot e abre o stream a partir dele", async () => {
    const dashboard = await startedDashboard();

    expect(dashboard.state().traffic?.exchanges).toEqual(FIRST_SNAPSHOT.exchanges);
    expect(dashboard.stream().url).toContain("since=5");
  });

  it("fica ao vivo quando o stream abre", async () => {
    const dashboard = await startedDashboard();

    dashboard.stream().open();

    expect(dashboard.state().connection).toBe(CONNECTION_STATUS.LIVE);
  });

  it("não abre uma segunda sincronização se já começou", async () => {
    const dashboard = await startedDashboard();

    dashboard.connection.start();
    await settle();

    expect(dashboard.sources.opened).toHaveLength(1);
  });
});

describe("TrafficConnection, com o stream aberto", () => {
  it("aplica os eventos e avisa quem assina", async () => {
    const dashboard = await startedDashboard();
    const listener = vi.fn();
    dashboard.connection.subscribe(listener);

    dashboard.stream().emit(STREAM_EVENT.METRICS, buildMetrics(30));

    expect(dashboard.state().traffic?.metrics.requestsPerSecond).toBe(30);
    expect(listener).toHaveBeenCalledOnce();
  });

  it("deixa de avisar quem cancelou a assinatura", async () => {
    const dashboard = await startedDashboard();
    const listener = vi.fn();
    const unsubscribe = dashboard.connection.subscribe(listener);

    unsubscribe();
    dashboard.stream().emit(STREAM_EVENT.METRICS, buildMetrics());

    expect(listener).not.toHaveBeenCalled();
  });

  it("mostra a reconexão enquanto o EventSource tenta de novo, e volta ao vivo quando ele consegue", async () => {
    const dashboard = await startedDashboard();
    dashboard.stream().open();

    dashboard.stream().interrupt();
    const during = dashboard.state().connection;
    dashboard.stream().open();

    expect([during, dashboard.state().connection]).toEqual([CONNECTION_STATUS.RECONNECTING, CONNECTION_STATUS.LIVE]);
  });
});

describe("TrafficConnection, quando a sincronização se perde", () => {
  it("recarrega o snapshot depois de um tempo quando o EventSource desiste", async () => {
    const dashboard = await startedDashboard();
    const gaveUp = dashboard.stream();

    gaveUp.giveUp();
    await vi.advanceTimersByTimeAsync(RESYNC_DELAY_MS);

    expect(dashboard.fetchSnapshot).toHaveBeenCalledTimes(2);
    expect(dashboard.stream()).not.toBe(gaveUp);
  });

  it("tenta de novo depois de um tempo quando o snapshot falha", async () => {
    const dashboard = new FakeDashboard();
    dashboard.failNext();
    dashboard.connection.start();
    await settle();
    const afterFailure = dashboard.state().connection;

    await vi.advanceTimersByTimeAsync(RESYNC_DELAY_MS);

    expect(afterFailure).toBe(CONNECTION_STATUS.RECONNECTING);
    expect(dashboard.state().traffic?.lastPosition).toBe(5);
  });

  it("troca o tráfego inteiro pelo snapshot novo quando o frevo reiniciou", async () => {
    const dashboard = await startedDashboard();
    const old = dashboard.stream();
    dashboard.respondNext(RESTARTED_SNAPSHOT);

    old.emit(STREAM_EVENT.EXCHANGE, buildExchange("a"), "1");
    await settle();

    expect(old.closed).toBe(true);
    expect(dashboard.state().traffic?.exchanges).toEqual(RESTARTED_SNAPSHOT.exchanges);
    expect(dashboard.stream().url).toContain("since=1");
  });
});

describe("TrafficConnection, ao parar", () => {
  it("fecha o stream", async () => {
    const dashboard = await startedDashboard();

    dashboard.connection.stop();

    expect(dashboard.stream().closed).toBe(true);
  });

  it("cancela a nova tentativa que estava marcada", async () => {
    const dashboard = await startedDashboard();
    dashboard.stream().giveUp();

    dashboard.connection.stop();
    await vi.advanceTimersByTimeAsync(RESYNC_DELAY_MS);

    expect(dashboard.fetchSnapshot).toHaveBeenCalledOnce();
  });

  it("descarta o snapshot que chega depois de parar", async () => {
    const dashboard = new FakeDashboard();
    dashboard.connection.start();

    dashboard.connection.stop();
    await settle();

    expect(dashboard.sources.opened).toHaveLength(0);
  });

  it("recomeça depois de parar, como no StrictMode", async () => {
    const dashboard = new FakeDashboard();
    dashboard.connection.start();
    dashboard.connection.stop();

    dashboard.connection.start();
    await settle();

    expect(dashboard.sources.opened).toHaveLength(1);
  });
});
