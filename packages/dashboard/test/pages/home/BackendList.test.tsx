import { BACKEND_STATE, STREAM_EVENT, type BackendStatus } from "@frevo/events";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { TrafficConnectionContext } from "../../../src/entities/traffic";
import { BackendList } from "../../../src/pages/home/ui/BackendList";
import { FakeDashboard } from "../../support/fake-dashboard";
import { buildBackend, buildSnapshot } from "../../support/traffic-snapshot";

// Montado no horário local, para o teste dar o mesmo resultado em qualquer fuso.
const SINCE = new Date(2026, 11, 14, 14, 2, 51).toISOString();

let dashboard: FakeDashboard;

function renderList(): void {
  dashboard = new FakeDashboard();
  render(
    <TrafficConnectionContext value={dashboard.connection}>
      <BackendList />
    </TrafficConnectionContext>,
  );
}

async function connectWith(backends: BackendStatus[]): Promise<void> {
  dashboard.respondNext(buildSnapshot({ backends }));
  dashboard.connection.start();
  await waitFor(() => expect(dashboard.sources.opened).toHaveLength(1));
}

function panel(): HTMLElement {
  return screen.getByRole("region", { name: "Backends" });
}

function itemOf(address: string): HTMLElement {
  const item = within(panel()).getByText(address).closest("li");
  if (item === null) throw new Error(`Sem item para ${address}`);
  return item;
}

afterEach(() => {
  dashboard.connection.stop();
});

describe("BackendList", () => {
  it("avisa que espera o frevo antes do primeiro snapshot", () => {
    renderList();

    expect(within(panel()).getByText("Aguardando o frevo.")).toBeDefined();
  });

  it("mostra desde quando cada backend está no estado atual", async () => {
    renderList();

    await connectWith([buildBackend("localhost:3000", { since: SINCE })]);

    expect(within(itemOf("localhost:3000")).getByText("Desde 14:02:51")).toBeDefined();
  });

  it("diz quais rotas cada backend atende, quando há rotas", async () => {
    renderList();

    await connectWith([buildBackend("localhost:3000", { routes: ["/api", "/auth"] }), buildBackend("localhost:3001", { routes: ["/"] })]);

    expect(itemOf("localhost:3000").textContent).toContain("Rotas: /api, /auth");
    expect(itemOf("localhost:3001").textContent).toContain("Rotas: /");
  });

  it("não fala de rotas quando todos os backends atendem tudo", async () => {
    renderList();

    await connectWith([buildBackend("localhost:3000")]);

    expect(itemOf("localhost:3000").textContent).not.toContain("Rotas");
  });

  it("marca o backend de pé como ativo e o que saiu do rodízio como inativo", async () => {
    renderList();

    await connectWith([buildBackend("localhost:3000"), buildBackend("localhost:3002", { state: BACKEND_STATE.DOWN })]);

    expect(within(itemOf("localhost:3000")).getByText("Ativo")).toBeDefined();
    expect(within(itemOf("localhost:3002")).getByText("Inativo")).toBeDefined();
  });

  it("acompanha o evento de um backend que caiu", async () => {
    renderList();
    await connectWith([buildBackend("localhost:3000")]);

    act(() => dashboard.stream().emit(STREAM_EVENT.BACKEND, buildBackend("localhost:3000", { state: BACKEND_STATE.DOWN }), "1"));

    expect(within(itemOf("localhost:3000")).getByText("Inativo")).toBeDefined();
  });

  it("deixa a lista focável, para rolar pelo teclado quando os backends não cabem", async () => {
    renderList();
    await connectWith([buildBackend("localhost:3000")]);

    act(() => within(panel()).getByRole("list").focus());

    expect(document.activeElement).toBe(within(panel()).getByRole("list"));
  });

  it("explica que não há backends quando o frevo atende pelas rotas da aplicação", async () => {
    renderList();

    await connectWith([]);

    expect(panel().textContent).toContain("rotas da aplicação");
  });
});
