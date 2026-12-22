import { STREAM_EVENT, type ExchangeEvent, type HeaderList, type TrafficSnapshot } from "@frevo/events";
import { act, render, waitFor } from "@testing-library/react";
import { createMemoryRouter } from "react-router";
import { RouterProvider } from "react-router/dom";
import { expect } from "vitest";

import { TrafficConnectionContext } from "../../src/entities/traffic";
import { ExchangePage } from "../../src/pages/exchange";
import { ROUTE_PATH } from "../../src/shared/config";
import { FakeDashboard } from "./fake-dashboard";
import { buildExchange, buildSnapshot } from "./traffic-snapshot";

// A tela de detalhe num roteador em memória, ligada a um servidor falso; no lugar da lista, uma rota vazia.
export class ExchangePageHarness {
  readonly dashboard = new FakeDashboard();
  readonly router;
  private nextPosition = 1;

  constructor(exchangeId = "1", state?: unknown) {
    const routes = [{ path: ROUTE_PATH.EXCHANGE, element: <ExchangePage /> }, { path: ROUTE_PATH.TRAFFIC, element: <p>A lista</p> }];
    this.router = createMemoryRouter(routes, { initialEntries: [{ pathname: `/traffic/${exchangeId}`, state }] });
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

  stop(): void {
    this.dashboard.connection.stop();
  }
}

// Uma requisição encaminhada ao backend, com os cabeçalhos de cada salto.
export function buildForwarded(id: string, received: HeaderList, forwarded: HeaderList): ExchangeEvent {
  const exchange = buildExchange(id);
  const request = { method: "POST", target: "/orders", version: "HTTP/1.1", headers: received, bodyBytes: 0, replayable: true };
  return { ...exchange, request: { ...request, forwarded: { target: "/orders", headers: forwarded } } };
}
