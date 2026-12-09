import { EXCHANGE_PHASE } from "@frevo/events";
import { describe, expect, it } from "vitest";
import { TrafficHub, type StreamEntry } from "../../src/dashboard/traffic-hub.js";
import { buildExchangeEvent } from "../support/exchange-event.js";

const SMALL_CAPACITY = 2;

function recordStartedAndFinished(hub: TrafficHub): void {
  hub.record(buildExchangeEvent("a"));
  hub.record(buildExchangeEvent("b"));
  hub.record(buildExchangeEvent("a", EXCHANGE_PHASE.FINISHED));
}

function describeEntries(entries: StreamEntry[]): string[] {
  return entries.map(({ position, event }) => `${position}:${event.id}:${event.phase}`);
}

describe("TrafficHub", () => {
  describe("snapshot", () => {
    it("começa sem trocas, na posição 0", () => {
      expect(new TrafficHub().snapshot()).toEqual({ exchanges: [], lastEventId: "0" });
    });

    it("guarda o estado mais novo de cada troca, no lugar em que ela chegou", () => {
      const hub = new TrafficHub();
      recordStartedAndFinished(hub);

      const { exchanges } = hub.snapshot();
      expect(exchanges.map(({ id, phase }) => `${id}:${phase}`)).toEqual(["a:finished", "b:started"]);
    });

    it("conta a posição a cada evento, inclusive os dois de uma mesma troca", () => {
      const hub = new TrafficHub();
      recordStartedAndFinished(hub);

      expect(hub.snapshot().lastEventId).toBe("3");
    });

    it("descarta a troca mais antiga quando passa da capacidade", () => {
      const hub = new TrafficHub(SMALL_CAPACITY);
      ["a", "b", "c"].forEach((id) => hub.record(buildExchangeEvent(id)));

      expect(hub.snapshot().exchanges.map(({ id }) => id)).toEqual(["b", "c"]);
    });
  });

  describe("entriesAfter", () => {
    it("devolve, em ordem, o estado mais novo das trocas que mudaram depois da posição", () => {
      const hub = new TrafficHub();
      recordStartedAndFinished(hub);

      expect(describeEntries(hub.entriesAfter(1))).toEqual(["2:b:started", "3:a:finished"]);
    });

    it("não devolve nada para quem já tem a última posição", () => {
      const hub = new TrafficHub();
      recordStartedAndFinished(hub);

      expect(hub.entriesAfter(hub.currentPosition())).toEqual([]);
    });

    it("devolve tudo para uma posição de um frevo anterior, que já foi reiniciado", () => {
      const hub = new TrafficHub();
      recordStartedAndFinished(hub);

      expect(describeEntries(hub.entriesAfter(900))).toEqual(["2:b:started", "3:a:finished"]);
    });
  });

  describe("subscribe", () => {
    it("entrega cada evento novo com a posição dele", () => {
      const hub = new TrafficHub();
      const received: StreamEntry[] = [];
      hub.subscribe((entry) => received.push(entry));

      recordStartedAndFinished(hub);

      expect(describeEntries(received)).toEqual(["1:a:started", "2:b:started", "3:a:finished"]);
    });

    it("para de entregar depois de cancelada", () => {
      const hub = new TrafficHub();
      const received: StreamEntry[] = [];
      const unsubscribe = hub.subscribe((entry) => received.push(entry));

      unsubscribe();
      hub.record(buildExchangeEvent("a"));

      expect(received).toEqual([]);
    });
  });
});
