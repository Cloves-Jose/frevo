import type { TrafficSnapshot } from "@frevo/events";
import { describe, expect, it } from "vitest";

import { selectExchangeById } from "../../../../src/entities/traffic";
import { FakeDashboard } from "../../../support/fake-dashboard";
import { buildExchange, buildFailedExchange, buildSnapshot } from "../../../support/traffic-snapshot";

async function stateAfter(overrides: Partial<TrafficSnapshot>) {
  const dashboard = new FakeDashboard();
  dashboard.respondNext(buildSnapshot(overrides));
  dashboard.connection.start();
  await Promise.resolve();
  await Promise.resolve();
  const state = dashboard.state();
  dashboard.connection.stop();
  return state;
}

describe("selectExchangeById", () => {
  it("acha a troca entre as guardadas", async () => {
    const state = await stateAfter({ exchanges: [buildExchange("1"), buildExchange("2")] });

    expect(selectExchangeById("2")(state)?.requestId).toBe("request-2");
  });

  it("acha a última falha, que o servidor mantém depois de ela sair das guardadas", async () => {
    const state = await stateAfter({ exchanges: [buildExchange("900")], lastFailure: buildFailedExchange("3") });

    expect(selectExchangeById("3")(state)?.requestId).toBe("request-3");
  });

  it("não acha a troca que o servidor não guarda mais", async () => {
    const state = await stateAfter({ exchanges: [buildExchange("900")], lastFailure: buildFailedExchange("3") });

    expect(selectExchangeById("1")(state)).toBeUndefined();
  });
});
