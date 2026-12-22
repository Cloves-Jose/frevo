import { CONNECTION_USE, FAILED_HOP, PROXY_ERROR, RESPONSE_ORIGIN, STREAM_EVENT, type FailedExchange } from "@frevo/events";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it } from "vitest";

import { TrafficConnectionContext } from "../../../src/entities/traffic";
import { LastError } from "../../../src/pages/home/ui/LastError";
import { FakeDashboard } from "../../support/fake-dashboard";
import { buildExchange, buildSnapshot } from "../../support/traffic-snapshot";

// Montado no horário local, para o teste dar o mesmo resultado em qualquer fuso.
const STARTED_AT = new Date(2026, 11, 14, 14, 4, 12).toISOString();

let dashboard: FakeDashboard;

function renderPanel(): void {
  dashboard = new FakeDashboard();
  render(
    <TrafficConnectionContext value={dashboard.connection}>
      <MemoryRouter>
        <LastError />
      </MemoryRouter>
    </TrafficConnectionContext>,
  );
}

async function connectWith(lastFailure?: FailedExchange): Promise<void> {
  dashboard.respondNext(buildSnapshot(lastFailure === undefined ? {} : { lastFailure }));
  dashboard.connection.start();
  await waitFor(() => expect(dashboard.sources.opened).toHaveLength(1));
}

function badGateway(id: string): FailedExchange {
  return {
    ...buildExchange(id),
    startedAt: STARTED_AT,
    request: { method: "POST", target: "/api/orders", version: "HTTP/1.1", headers: [], bodyBytes: 0, replayable: true },
    attempts: [{ backend: "localhost:3000", outcome: PROXY_ERROR.CONNECTION_TERMINATED, connection: CONNECTION_USE.NEW }],
    error: { type: PROXY_ERROR.CONNECTION_TERMINATED, origin: RESPONSE_ORIGIN.PROXY, hop: FAILED_HOP.FREVO_BACKEND, status: 502 },
  };
}

function panel(): HTMLElement {
  return screen.getByRole("region", { name: "Último erro" });
}

afterEach(() => {
  dashboard.connection.stop();
});

describe("LastError", () => {
  it("avisa que espera o frevo antes do primeiro snapshot", () => {
    renderPanel();

    expect(within(panel()).getByText("Aguardando o frevo.")).toBeDefined();
  });

  it("avisa quando nenhuma troca falhou desde que o frevo começou", async () => {
    renderPanel();

    await connectWith();

    expect(within(panel()).getByText("Nenhuma falha desde que o frevo começou.")).toBeDefined();
  });

  it("mostra o status, a requisição e o horário da falha", async () => {
    renderPanel();

    await connectWith(badGateway("1"));

    expect(["502", "POST /api/orders", "14:04:12"].map((text) => within(panel()).getByText(text))).toHaveLength(3);
  });

  it("diz ao leitor de tela em que ponto do caminho a falha aconteceu", async () => {
    renderPanel();

    await connectWith(badGateway("1"));

    expect(within(panel()).getByText("A falha foi entre o frevo e o backend.")).toBeDefined();
  });

  it("explica de onde veio o erro e o que fazer, com o link para aprofundar", async () => {
    renderPanel();

    await connectWith(badGateway("1"));

    expect(within(panel()).getByText("Gerado pelo proxy, não pelo seu código")).toBeDefined();
    expect(within(panel()).getByRole("link", { name: "Entenda este erro" }).getAttribute("href")).toBe(
      "https://developer.mozilla.org/pt-BR/docs/Web/HTTP/Reference/Status/502",
    );
  });

  it("leva ao detalhe da troca que falhou", async () => {
    renderPanel();

    await connectWith(badGateway("7"));

    expect(within(panel()).getByRole("link", { name: "POST /api/orders" }).getAttribute("href")).toBe("/traffic/7");
  });

  it("passa para a falha nova que chega pelo stream", async () => {
    renderPanel();
    await connectWith(badGateway("1"));

    const timeout = {
      ...badGateway("2"),
      error: { type: PROXY_ERROR.HTTP_RESPONSE_TIMEOUT, origin: RESPONSE_ORIGIN.PROXY, hop: FAILED_HOP.FREVO_BACKEND, status: 504 },
    };
    act(() => dashboard.stream().emit(STREAM_EVENT.FAILURE, timeout, "1"));

    expect(within(panel()).getByText("504")).toBeDefined();
  });
});
