import { COMPLETION, EXCHANGE_PHASE, STREAM_EVENT, type ExchangeEvent, type TrafficSnapshot } from "@frevo/events";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import { createMemoryRouter } from "react-router";
import { RouterProvider } from "react-router/dom";
import { expect } from "vitest";

import { TrafficConnectionContext } from "../../src/entities/traffic";
import { TrafficPage } from "../../src/pages/traffic";
import { FakeDashboard } from "./fake-dashboard";
import { buildExchange, buildSnapshot } from "./traffic-snapshot";

export const TRAFFIC_PATH = "/traffic";
// Montado no horário local, para o teste dar o mesmo resultado em qualquer fuso.
export const STARTED_AT = new Date(2026, 11, 14, 14, 4, 15, 481).toISOString();

// A tela de tráfego dentro de um roteador em memória, com os filtros na URL, ligada a um servidor falso.
export class TrafficPageHarness {
  readonly dashboard = new FakeDashboard();
  readonly router;
  private nextPosition = 1;

  constructor(path = TRAFFIC_PATH) {
    this.router = createMemoryRouter([{ path: TRAFFIC_PATH, element: <TrafficPage /> }], { initialEntries: [path] });
    render(
      <TrafficConnectionContext value={this.dashboard.connection}>
        <RouterProvider router={this.router} />
      </TrafficConnectionContext>,
    );
  }

  async connectWith(exchanges: ExchangeEvent[], overrides: Partial<TrafficSnapshot> = {}): Promise<void> {
    this.dashboard.respondNext(buildSnapshot({ exchanges, ...overrides }));
    this.dashboard.connection.start();
    await waitFor(() => expect(this.dashboard.sources.opened).toHaveLength(1));
  }

  receive(exchange: ExchangeEvent): void {
    act(() => this.dashboard.stream().emit(STREAM_EVENT.EXCHANGE, exchange, String(this.nextPosition++)));
  }

  search(): string {
    return this.router.state.location.search;
  }

  stop(): void {
    this.dashboard.connection.stop();
  }
}

export function finished(id: string): ExchangeEvent {
  return {
    ...buildExchange(id, EXCHANGE_PHASE.FINISHED),
    startedAt: STARTED_AT,
    backend: "localhost:3000",
    timings: { firstByteMs: 20, totalMs: 23 },
    outcome: { completion: COMPLETION.COMPLETE, bodyBytes: 4198 },
  };
}

// As linhas do corpo da tabela, sem a do cabeçalho, cada uma como o texto das células.
export function bodyRows(): string[][] {
  return within(screen.getByRole("table"))
    .getAllByRole("row")
    .slice(1)
    .map((row) => within(row).getAllByRole("cell").map((cell) => cell.textContent ?? ""));
}

export function targets(): string[] {
  return bodyRows().map((cells) => cells[2] ?? "");
}
