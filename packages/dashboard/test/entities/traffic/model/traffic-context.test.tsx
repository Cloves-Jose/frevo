import { STREAM_EVENT } from "@frevo/events";
import { act, render, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { selectMetrics, TrafficConnectionContext, useTrafficSelector } from "../../../../src/entities/traffic";
import { FakeDashboard } from "../../../support/fake-dashboard";
import { buildExchange, buildMetrics } from "../../../support/traffic-snapshot";

let dashboard: FakeDashboard;
let renders = 0;

// Um componente que só lê as métricas e conta quantas vezes desenhou.
function MetricsProbe() {
  useTrafficSelector(selectMetrics);
  renders += 1;
  return null;
}

async function renderProbe(): Promise<void> {
  dashboard = new FakeDashboard();
  renders = 0;
  render(
    <TrafficConnectionContext value={dashboard.connection}>
      <MetricsProbe />
    </TrafficConnectionContext>,
  );
  dashboard.connection.start();
  await waitFor(() => expect(dashboard.sources.opened).toHaveLength(1));
}

afterEach(() => {
  dashboard.connection.stop();
});

describe("useTrafficSelector", () => {
  it("não redesenha quem lê as métricas quando chega uma troca", async () => {
    await renderProbe();
    const before = renders;

    act(() => dashboard.stream().emit(STREAM_EVENT.EXCHANGE, buildExchange("novo"), "6"));

    expect(renders).toBe(before);
  });

  it("redesenha quando chegam métricas novas", async () => {
    await renderProbe();
    const before = renders;

    act(() => dashboard.stream().emit(STREAM_EVENT.METRICS, buildMetrics(12)));

    expect(renders).toBe(before + 1);
  });
});
