import { beforeAll, describe, expect, it } from "vitest";
import { createExchangeIds, recordSafely, recordToAll } from "../../src/traffic/traffic-settings.js";
import { buildExchangeEvent } from "../support/exchange-event.js";
import { silenceServerLogs } from "../support/tcp-server.js";
import { TrafficLog } from "../support/traffic.js";

beforeAll(() => {
  silenceServerLogs();
});

describe("recordToAll", () => {
  it("entrega cada evento a todos os receptores", () => {
    const logs = [new TrafficLog(), new TrafficLog()];

    recordToAll(logs).record(buildExchangeEvent("a"));

    expect(logs.map(({ events }) => events.map(({ id }) => id))).toEqual([["a"], ["a"]]);
  });
});

describe("recordSafely", () => {
  it("entrega o evento ao receptor", () => {
    const log = new TrafficLog();

    recordSafely(log, buildExchangeEvent("a"));

    expect(log.events.map(({ id }) => id)).toEqual(["a"]);
  });

  it("não deixa a falha do receptor chegar a quem registra", () => {
    const broken = {
      record: () => {
        throw new Error("receptor com defeito");
      },
    };

    expect(() => recordSafely(broken, buildExchangeEvent("a"))).not.toThrow();
  });
});

describe("createExchangeIds", () => {
  it("numera as trocas na ordem, a partir de 1", () => {
    const nextId = createExchangeIds();

    expect([nextId(), nextId(), nextId()]).toEqual(["1", "2", "3"]);
  });

  it("cada sequência começa do zero", () => {
    createExchangeIds()();

    expect(createExchangeIds()()).toBe("1");
  });
});
