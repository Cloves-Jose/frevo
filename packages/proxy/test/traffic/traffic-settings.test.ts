import { describe, expect, it } from "vitest";
import { recordToAll } from "../../src/traffic/traffic-settings.js";
import { buildExchangeEvent } from "../support/exchange-event.js";
import { TrafficLog } from "../support/traffic.js";

describe("recordToAll", () => {
  it("entrega cada evento a todos os receptores", () => {
    const logs = [new TrafficLog(), new TrafficLog()];

    recordToAll(logs).record(buildExchangeEvent("a"));

    expect(logs.map(({ events }) => events.map(({ id }) => id))).toEqual([["a"], ["a"]]);
  });
});
