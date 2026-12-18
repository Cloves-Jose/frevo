import { STREAM_EVENT, type MetricsSample } from "@frevo/events";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { TrafficConnectionContext } from "../../../src/entities/traffic";
import { MetricSummary } from "../../../src/pages/home/ui/MetricSummary";
import { FakeDashboard } from "../../support/fake-dashboard";
import { buildMetrics, buildSnapshot } from "../../support/traffic-snapshot";

const RATE_LABEL = "Requisições por segundo";
const LATENCY_LABEL = "Tempo até o primeiro byte";
const ERRORS_LABEL = "Erros 4xx e 5xx, por quem gerou";
const OPEN_LABEL = "Abertos agora";

let dashboard: FakeDashboard;

function renderSummary(): void {
  dashboard = new FakeDashboard();
  render(
    <TrafficConnectionContext value={dashboard.connection}>
      <MetricSummary />
    </TrafficConnectionContext>,
  );
}

// O valor é o <dd> logo depois do termo: é assim que o leitor de tela os associa.
function valueElementOf(label: string): HTMLElement {
  const value = screen.getByText(label).closest("dt")?.nextElementSibling;
  if (!(value instanceof HTMLElement)) throw new Error(`Sem valor para ${label}`);
  return value;
}

function valueOf(label: string): string | null {
  return valueElementOf(label).textContent;
}

function breakdownOf(label: string): (string | null)[] {
  return within(valueElementOf(label))
    .queryAllByRole("listitem")
    .map((item) => item.textContent);
}

async function connectWith(metrics: MetricsSample): Promise<void> {
  dashboard.respondNext(buildSnapshot({ metrics }));
  dashboard.connection.start();
  await waitFor(() => expect(dashboard.sources.opened).toHaveLength(1));
}

afterEach(() => {
  dashboard.connection.stop();
});

describe("MetricSummary", () => {
  it("mostra um traço, e não um zero, em cada métrica antes do primeiro snapshot", () => {
    renderSummary();

    expect([RATE_LABEL, LATENCY_LABEL, ERRORS_LABEL, OPEN_LABEL].map(valueOf)).toEqual(["—", "—", "—", "—"]);
  });

  it("mostra a taxa do snapshot no formato brasileiro", async () => {
    renderSummary();

    await connectWith(buildMetrics(42.5));

    expect(valueOf(RATE_LABEL)).toBe("42,5/s");
  });

  it("acompanha a taxa de cada evento de métricas", async () => {
    renderSummary();
    await connectWith(buildMetrics(42.5));

    act(() => dashboard.stream().emit(STREAM_EVENT.METRICS, buildMetrics(7)));

    expect(valueOf(RATE_LABEL)).toBe("7/s");
  });

  it("mostra o p50 e o p95 do tempo até o primeiro byte", async () => {
    renderSummary();

    await connectWith({ ...buildMetrics(), latencyMs: { p50: 18, p95: 140 } });

    expect(valueOf(LATENCY_LABEL)).toBe("18 ms p50 140 ms p95");
  });

  it("mostra em segundos a latência a partir de um segundo, para ela caber na coluna", async () => {
    renderSummary();

    await connectWith({ ...buildMetrics(), latencyMs: { p50: 18, p95: 1234 } });

    expect(valueOf(LATENCY_LABEL)).toBe("18 ms p50 1,2 s p95");
  });

  it("mostra um traço na latência quando nenhuma troca terminou no último minuto", async () => {
    renderSummary();
    const { latencyMs: _absent, ...withoutLatency } = buildMetrics();

    await connectWith(withoutLatency);

    expect(valueOf(LATENCY_LABEL)).toBe("—");
  });

  it("soma os erros e lista só as origens que os geraram", async () => {
    renderSummary();

    await connectWith({ ...buildMetrics(), errors: { backend: 3, proxy: 1, application: 0, connection: 0 } });

    expect(within(valueElementOf(ERRORS_LABEL)).getByText("4")).toBeDefined();
    expect(breakdownOf(ERRORS_LABEL)).toEqual(["Backend: 3", "Proxy: 1"]);
  });

  it("não lista origens quando não houve erro", async () => {
    renderSummary();

    await connectWith(buildMetrics());

    expect(breakdownOf(ERRORS_LABEL)).toEqual([]);
  });

  it("mostra as conexões abertas, com os streams e os túneis ao lado", async () => {
    renderSummary();

    await connectWith({ ...buildMetrics(), openConnections: 2, openStreams: 1, openTunnels: 0 });

    expect(within(valueElementOf(OPEN_LABEL)).getByText("conexões")).toBeDefined();
    expect(breakdownOf(OPEN_LABEL)).toEqual(["Streams: 1", "Túneis: 0"]);
  });

  it("explica a métrica num tooltip, aberto pelo botão ao lado do rótulo", async () => {
    renderSummary();

    act(() => screen.getByRole("button", { name: `O que é ${RATE_LABEL}` }).focus());

    expect((await screen.findByRole("tooltip")).textContent).toBe(
      "A média de requisições que terminaram a cada segundo no último minuto.",
    );
  });
});
