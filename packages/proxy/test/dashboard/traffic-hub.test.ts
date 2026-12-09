import { BACKEND_STATE, EXCHANGE_PHASE, PROXY_ERROR, STREAM_EVENT } from "@frevo/events";
import { describe, expect, it } from "vitest";
import { TrafficHub, type StreamMessage } from "../../src/dashboard/traffic-hub.js";
import { buildBackendStatus, buildMetricsSample } from "../support/dashboard-sources.js";
import { buildExchangeEvent } from "../support/exchange-event.js";

const SMALL_CAPACITY = 2;
const DOWN = { state: BACKEND_STATE.DOWN, reason: PROXY_ERROR.CONNECTION_REFUSED };

function recordStartedAndFinished(hub: TrafficHub): void {
  hub.record(buildExchangeEvent("a"));
  hub.record(buildExchangeEvent("b"));
  hub.record(buildExchangeEvent("a", EXCHANGE_PHASE.FINISHED));
}

// Posição, tipo do evento e o que o identifica: o id e a fase de uma troca, o endereço e o estado de um backend.
function describeMessages(messages: StreamMessage[]): string[] {
  return messages.map(({ position, event }) => `${position ?? "-"}:${event.name}:${identify(event)}`);
}

function identify(event: StreamMessage["event"]): string {
  if (event.name === STREAM_EVENT.EXCHANGE) {
    return `${event.data.id}:${event.data.phase}`;
  }
  return event.name === STREAM_EVENT.BACKEND ? `${event.data.address}:${event.data.state}` : "";
}

function listen(hub: TrafficHub): StreamMessage[] {
  const received: StreamMessage[] = [];
  hub.subscribe((message) => received.push(message));
  return received;
}

describe("TrafficHub", () => {
  describe("trocas", () => {
    it("começa sem trocas, na posição 0", () => {
      const hub = new TrafficHub();

      expect([hub.listExchanges(), hub.currentPosition()]).toEqual([[], 0]);
    });

    it("guarda o estado mais novo de cada troca, no lugar em que ela chegou", () => {
      const hub = new TrafficHub();
      recordStartedAndFinished(hub);

      expect(hub.listExchanges().map(({ id, phase }) => `${id}:${phase}`)).toEqual(["a:finished", "b:started"]);
    });

    it("conta a posição a cada evento, inclusive os dois de uma mesma troca", () => {
      const hub = new TrafficHub();
      recordStartedAndFinished(hub);

      expect(hub.currentPosition()).toBe(3);
    });

    it("descarta a troca mais antiga quando passa da capacidade", () => {
      const hub = new TrafficHub(SMALL_CAPACITY);
      ["a", "b", "c"].forEach((id) => hub.record(buildExchangeEvent(id)));

      expect(hub.listExchanges().map(({ id }) => id)).toEqual(["b", "c"]);
    });
  });

  describe("entriesAfter", () => {
    it("devolve, em ordem, o estado mais novo das trocas que mudaram depois da posição", () => {
      const hub = new TrafficHub();
      recordStartedAndFinished(hub);

      expect(describeMessages(hub.entriesAfter(1))).toEqual(["2:exchange:b:started", "3:exchange:a:finished"]);
    });

    it("não devolve nada para quem já tem a última posição", () => {
      const hub = new TrafficHub();
      recordStartedAndFinished(hub);

      expect(hub.entriesAfter(hub.currentPosition())).toEqual([]);
    });

    it("devolve tudo para uma posição de um frevo anterior, que já foi reiniciado", () => {
      const hub = new TrafficHub();
      recordStartedAndFinished(hub);

      expect(describeMessages(hub.entriesAfter(900))).toEqual(["2:exchange:b:started", "3:exchange:a:finished"]);
    });

    it("inclui a transição mais nova de cada backend, entre as trocas, na ordem das posições", () => {
      const hub = new TrafficHub();
      hub.recordBackend(buildBackendStatus("localhost:3001", DOWN));
      hub.record(buildExchangeEvent("a"));
      hub.recordBackend(buildBackendStatus("localhost:3001"));

      expect(describeMessages(hub.entriesAfter(0))).toEqual(["2:exchange:a:started", "3:backend:localhost:3001:up"]);
    });

    it("não inclui as métricas", () => {
      const hub = new TrafficHub();
      hub.publishMetrics(buildMetricsSample());

      expect(hub.entriesAfter(0)).toEqual([]);
    });
  });

  describe("subscribe", () => {
    it("entrega cada evento novo com a posição dele", () => {
      const hub = new TrafficHub();
      const received = listen(hub);

      recordStartedAndFinished(hub);
      hub.recordBackend(buildBackendStatus("localhost:3001", DOWN));

      expect(describeMessages(received)).toEqual([
        "1:exchange:a:started",
        "2:exchange:b:started",
        "3:exchange:a:finished",
        "4:backend:localhost:3001:down",
      ]);
    });

    it("entrega as métricas sem posição, e sem avançar a do stream", () => {
      const hub = new TrafficHub();
      const received = listen(hub);

      hub.publishMetrics(buildMetricsSample());

      expect([describeMessages(received), hub.currentPosition()]).toEqual([["-:metrics:"], 0]);
    });

    it("para de entregar depois de cancelada", () => {
      const hub = new TrafficHub();
      const received: StreamMessage[] = [];
      const unsubscribe = hub.subscribe((message) => received.push(message));

      unsubscribe();
      hub.record(buildExchangeEvent("a"));

      expect(received).toEqual([]);
    });
  });
});
