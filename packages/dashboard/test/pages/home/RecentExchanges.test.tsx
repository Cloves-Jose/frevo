import { COMPLETION, EXCHANGE_KIND, EXCHANGE_PHASE, STREAM_EVENT, type ExchangeEvent } from "@frevo/events";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it } from "vitest";

import { TrafficConnectionContext } from "../../../src/entities/traffic";
import { RecentExchanges } from "../../../src/pages/home/ui/RecentExchanges";
import { FakeDashboard } from "../../support/fake-dashboard";
import { buildExchange, buildSnapshot } from "../../support/traffic-snapshot";

// Montado no horário local, para o teste dar o mesmo resultado em qualquer fuso.
const STARTED_AT = new Date(2026, 11, 14, 14, 4, 15).toISOString();

let dashboard: FakeDashboard;

function renderTable(): void {
  dashboard = new FakeDashboard();
  render(
    <TrafficConnectionContext value={dashboard.connection}>
      <MemoryRouter>
        <RecentExchanges />
      </MemoryRouter>
    </TrafficConnectionContext>,
  );
}

async function connectWith(exchanges: ExchangeEvent[]): Promise<void> {
  dashboard.respondNext(buildSnapshot({ exchanges }));
  dashboard.connection.start();
  await waitFor(() => expect(dashboard.sources.opened).toHaveLength(1));
}

function finished(id: string): ExchangeEvent {
  return {
    ...buildExchange(id, EXCHANGE_PHASE.FINISHED),
    startedAt: STARTED_AT,
    backend: "localhost:3000",
    timings: { firstByteMs: 20, totalMs: 23 },
    outcome: { completion: COMPLETION.COMPLETE, bodyBytes: 4198 },
  };
}

function panel(): HTMLElement {
  return screen.getByRole("region", { name: "Últimas trocas" });
}

// As linhas do corpo da tabela, sem a do cabeçalho, cada uma como o texto das células.
function bodyRows(): string[][] {
  return within(panel())
    .getAllByRole("row")
    .slice(1)
    .map((row) => within(row).getAllByRole("cell").map((cell) => cell.textContent ?? ""));
}

afterEach(() => {
  dashboard.connection.stop();
});

describe("RecentExchanges", () => {
  it("avisa que espera o frevo antes do primeiro snapshot", () => {
    renderTable();

    expect(within(panel()).getByText("Aguardando o frevo.")).toBeDefined();
  });

  it("avisa quando nenhuma troca passou pelo frevo ainda", async () => {
    renderTable();

    await connectWith([]);

    expect(within(panel()).getByText(/Nenhuma troca ainda/)).toBeDefined();
  });

  it("mostra a hora, a requisição, o status, o tipo, o backend, a duração e os bytes de cada troca", async () => {
    renderTable();

    await connectWith([finished("users")]);

    expect(bodyRows()).toEqual([["14:04:15", "GET /users", "200", "HTTP", "localhost:3000", "23 ms", "4,1 KiB"]]);
  });

  it("mostra uma troca que ainda não terminou como em andamento, sem os bytes", async () => {
    renderTable();

    await connectWith([{ ...buildExchange("events"), kind: EXCHANGE_KIND.STREAM, startedAt: STARTED_AT }]);

    expect(bodyRows()[0]?.slice(3)).toEqual(["Stream", "—", "em andamento", "—"]);
  });

  it("põe as trocas mais recentes no topo", async () => {
    renderTable();

    await connectWith([finished("primeira"), finished("segunda")]);

    expect(bodyRows().map((cells) => cells[1])).toEqual(["GET /segunda", "GET /primeira"]);
  });

  it("põe no topo a troca nova que chega pelo stream", async () => {
    renderTable();
    await connectWith([finished("antiga")]);

    act(() => dashboard.stream().emit(STREAM_EVENT.EXCHANGE, finished("nova"), "1"));

    expect(bodyRows()[0]?.[1]).toBe("GET /nova");
  });

  it("mostra só as 50 mais recentes, porque a lista inteira está no tráfego ao vivo", async () => {
    renderTable();

    await connectWith(Array.from({ length: 60 }, (_, index) => finished(String(index))));

    expect([bodyRows().length, bodyRows()[0]?.[1]]).toEqual([50, "GET /59"]);
  });

  it("dá à tabela um nome que diz a ordem das linhas", async () => {
    renderTable();

    await connectWith([finished("users")]);

    expect(within(panel()).getByRole("table", { name: "Últimas trocas, da mais recente para a mais antiga" })).toBeDefined();
  });
});
