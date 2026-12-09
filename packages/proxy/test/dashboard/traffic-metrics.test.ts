import { EXCHANGE_KIND, EXCHANGE_PHASE, RESPONSE_ORIGIN, type ExchangeEvent, type ExchangeKind, type ResponseOrigin } from "@frevo/events";
import { describe, expect, it } from "vitest";
import { TrafficMetrics } from "../../src/dashboard/traffic-metrics.js";
import { buildExchangeEvent } from "../support/exchange-event.js";
import { ManualClock } from "../support/manual-clock.js";

const ONE_SECOND_MS = 1_000;
const WINDOW_MS = 60_000;

interface FinishedExchange {
  status?: number;
  origin?: ResponseOrigin;
  firstByteMs?: number;
  totalMs?: number;
}

let nextId = 0;

function finished({ status = 200, origin = RESPONSE_ORIGIN.BACKEND, firstByteMs = 1, totalMs = firstByteMs }: FinishedExchange = {}): ExchangeEvent {
  const event = buildExchangeEvent(String((nextId += 1)), EXCHANGE_PHASE.FINISHED);
  return { ...event, response: { ...event.response, status, origin }, timings: { firstByteMs, totalMs } };
}

function exchangeOf(kind: ExchangeKind, id: string): { started: ExchangeEvent; finished: ExchangeEvent } {
  return { started: { ...buildExchangeEvent(id), kind }, finished: { ...buildExchangeEvent(id, EXCHANGE_PHASE.FINISHED), kind } };
}

function metricsAt(clock: ManualClock): TrafficMetrics {
  return new TrafficMetrics(clock.read);
}

// Várias trocas iguais, terminadas no mesmo instante.
interface RepeatedExchange extends FinishedExchange {
  times: number;
}

function recordTimes(metrics: TrafficMetrics, { times, ...exchange }: RepeatedExchange): void {
  Array.from({ length: times }, () => metrics.record(finished(exchange)));
}

describe("TrafficMetrics", () => {
  it("começa sem tráfego e sem latência", () => {
    expect(metricsAt(new ManualClock()).summarize()).toEqual({
      requestsPerSecond: 0,
      errors: { backend: 0, proxy: 0, application: 0, connection: 0 },
      openStreams: 0,
      openTunnels: 0,
    });
  });

  describe("requisições por segundo", () => {
    it("divide pelos segundos que já passaram, nos primeiros segundos depois da partida", () => {
      const clock = new ManualClock();
      const metrics = metricsAt(clock);
      recordTimes(metrics, { times: 3 });
      clock.advance(9 * ONE_SECOND_MS);

      expect(metrics.summarize().requestsPerSecond).toBeCloseTo(0.3);
    });

    it("divide por 60 depois do primeiro minuto", () => {
      const clock = new ManualClock();
      const metrics = metricsAt(clock);
      clock.advance(2 * WINDOW_MS);
      recordTimes(metrics, { times: 60 });

      expect(metrics.summarize().requestsPerSecond).toBe(1);
    });

    it("esquece as trocas que terminaram há mais de 60 s", () => {
      const clock = new ManualClock();
      const metrics = metricsAt(clock);
      recordTimes(metrics, { times: 5 });
      clock.advance(WINDOW_MS);

      expect(metrics.summarize()).toMatchObject({ requestsPerSecond: 0 });
    });

    it("reaproveita o balde de um minuto atrás sem as trocas que ele tinha", () => {
      const clock = new ManualClock();
      const metrics = metricsAt(clock);
      recordTimes(metrics, { times: 5 });
      clock.advance(WINDOW_MS);
      recordTimes(metrics, { times: 60 });

      expect(metrics.summarize().requestsPerSecond).toBe(1);
    });

    it("não conta o começo de uma troca, só o fim", () => {
      const metrics = metricsAt(new ManualClock());
      metrics.record(buildExchangeEvent("a"));

      expect(metrics.summarize().requestsPerSecond).toBe(0);
    });
  });

  describe("latência", () => {
    it("dá o p50 e o p95 do tempo até o primeiro byte", () => {
      const metrics = metricsAt(new ManualClock());
      Array.from({ length: 100 }, (_, index) => metrics.record(finished({ firstByteMs: index + 1, totalMs: 10_000 })));

      expect(metrics.summarize().latencyMs).toEqual({ p50: 50, p95: 95 });
    });

    it("sai da janela junto com as trocas", () => {
      const clock = new ManualClock();
      const metrics = metricsAt(clock);
      recordTimes(metrics, { times: 1 });
      clock.advance(WINDOW_MS);

      expect(metrics.summarize()).not.toHaveProperty("latencyMs");
    });

    it("guarda no máximo 1 000 latências por segundo, mas conta todas as trocas", () => {
      const metrics = metricsAt(new ManualClock());
      recordTimes(metrics, { times: 1_000, firstByteMs: 1 });
      recordTimes(metrics, { times: 1_000, firstByteMs: 500 });

      expect(metrics.summarize()).toMatchObject({ requestsPerSecond: 2_000, latencyMs: { p50: 1, p95: 1 } });
    });
  });

  describe("erros", () => {
    it("conta as respostas 4xx e 5xx pela origem", () => {
      const metrics = metricsAt(new ManualClock());
      metrics.record(finished({ status: 400, origin: RESPONSE_ORIGIN.BACKEND }));
      metrics.record(finished({ status: 502, origin: RESPONSE_ORIGIN.PROXY }));
      metrics.record(finished({ status: 500, origin: RESPONSE_ORIGIN.APPLICATION }));
      metrics.record(finished({ status: 408, origin: RESPONSE_ORIGIN.CONNECTION }));
      metrics.record(finished({ status: 200, origin: RESPONSE_ORIGIN.BACKEND }));
      metrics.record(finished({ status: 399, origin: RESPONSE_ORIGIN.BACKEND }));

      expect(metrics.summarize().errors).toEqual({ backend: 1, proxy: 1, application: 1, connection: 1 });
    });

    it("esquece os erros que saíram da janela", () => {
      const clock = new ManualClock();
      const metrics = metricsAt(clock);
      metrics.record(finished({ status: 502, origin: RESPONSE_ORIGIN.PROXY }));
      clock.advance(WINDOW_MS);

      expect(metrics.summarize().errors.proxy).toBe(0);
    });
  });

  describe("streams e túneis abertos", () => {
    it("conta os que começaram e ainda não terminaram, sem as respostas comuns", () => {
      const metrics = metricsAt(new ManualClock());
      [EXCHANGE_KIND.STREAM, EXCHANGE_KIND.WEBSOCKET, EXCHANGE_KIND.HTTP].forEach((kind) => metrics.record(exchangeOf(kind, kind).started));

      expect(metrics.summarize()).toMatchObject({ openStreams: 1, openTunnels: 1 });
    });

    it("deixa de contar o que terminou", () => {
      const metrics = metricsAt(new ManualClock());
      const stream = exchangeOf(EXCHANGE_KIND.STREAM, "s");
      metrics.record(stream.started);
      metrics.record(stream.finished);

      expect(metrics.summarize().openStreams).toBe(0);
    });
  });
});
