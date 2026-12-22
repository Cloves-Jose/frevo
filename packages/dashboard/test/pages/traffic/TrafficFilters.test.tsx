import { FAILED_HOP, PROXY_ERROR, RESPONSE_ORIGIN, type ExchangeEvent } from "@frevo/events";
import { act, fireEvent, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { finished, targets, TrafficPageHarness } from "../../support/traffic-page";
import { buildSnapshot } from "../../support/traffic-snapshot";

const PROXY_CONFIG = {
  ...buildSnapshot().config,
  proxy: {
    backends: ["localhost:3000", "localhost:3001"],
    routes: [{ prefix: "/", backends: ["localhost:3000", "localhost:3001"], strategy: "round-robin" }],
    timeouts: { connectMs: 5_000, responseMs: 30_000 }, reuseConnections: true, chaos: {},
  },
};

let page: TrafficPageHarness;

function request(id: string, method: string, target: string): ExchangeEvent {
  const exchange = finished(id);
  return { ...exchange, request: { ...exchange.request!, method, target } };
}

// GET /users respondido pelo 3000, POST /api/orders criado pelo 3001 e POST /api/Orders/retry com 502 do proxy.
const EXCHANGES: ExchangeEvent[] = [
  request("1", "GET", "/users"),
  { ...request("2", "POST", "/api/orders"), backend: "localhost:3001", response: { ...finished("2").response, status: 201 } },
  {
    ...request("3", "POST", "/api/Orders/retry"),
    response: { ...finished("3").response, status: 502, origin: RESPONSE_ORIGIN.PROXY },
    error: { type: PROXY_ERROR.CONNECTION_REFUSED, origin: RESPONSE_ORIGIN.PROXY, hop: FAILED_HOP.FREVO_BACKEND, status: 502 },
  },
];

async function openAt(path?: string): Promise<void> {
  page = new TrafficPageHarness(path);
  await page.connectWith(EXCHANGES, { config: PROXY_CONFIG });
}

function filters(): HTMLElement {
  return screen.getByRole("search", { name: "Filtros do tráfego" });
}

function choose(label: string, option: string): void {
  act(() => {
    fireEvent.change(within(filters()).getByRole("combobox", { name: label }), { target: { value: option } });
  });
}

function typeSearch(text: string): void {
  act(() => {
    fireEvent.change(within(filters()).getByRole("searchbox", { name: "Buscar no caminho" }), { target: { value: text } });
  });
}

afterEach(() => {
  page.stop();
});

describe("filtros do tráfego ao vivo", () => {
  it("leva ao detalhe da troca com os filtros guardados para a volta", async () => {
    await openAt("/traffic?status=5xx");

    const link = screen.getByRole("link", { name: "/api/Orders/retry" });
    expect(link.getAttribute("href")).toBe("/traffic/3");
    await act(async () => fireEvent.click(link));

    expect(page.router.state.location.state).toEqual({ listSearch: "?status=5xx" });
  });

  it("filtra pelo status e guarda a escolha na URL", async () => {
    await openAt();

    choose("Status", "5xx");

    expect(targets()).toEqual(["/api/Orders/retry"]);
    expect(page.search()).toBe("?status=5xx");
  });

  it("filtra pela origem da resposta", async () => {
    await openAt();

    choose("Origem", "your-code");

    expect(targets()).toEqual(["/api/orders", "/users"]);
  });

  it("filtra pelo backend, com as opções da configuração", async () => {
    await openAt();

    choose("Backend", "localhost:3001");

    expect(targets()).toEqual(["/api/orders"]);
  });

  it("combina os filtros", async () => {
    await openAt();

    choose("Método", "POST");
    choose("Status", "2xx");

    expect(targets()).toEqual(["/api/orders"]);
  });

  it("busca no caminho sem diferenciar maiúsculas", async () => {
    await openAt();

    typeSearch("ORDERS");

    expect(targets()).toEqual(["/api/Orders/retry", "/api/orders"]);
  });

  it("conta quantas trocas passaram no filtro", async () => {
    await openAt();

    choose("Status", "failed");

    expect(within(filters()).getByText("1 de 3 trocas")).toBeDefined();
  });

  it("não mostra a contagem sem filtro", async () => {
    await openAt();

    expect(within(filters()).queryByText(/trocas?$/)).toBeNull();
  });

  it("tira todos os filtros, da lista e da URL", async () => {
    await openAt("/traffic?status=5xx&q=orders");

    fireEvent.click(within(filters()).getByRole("button", { name: "Limpar filtros" }));

    expect(targets()).toHaveLength(3);
    expect(page.search()).toBe("");
  });

  it("só deixa limpar os filtros quando há algum ativo", async () => {
    await openAt();

    expect(within(filters()).getByRole("button", { name: "Limpar filtros" })).toHaveProperty("disabled", true);
  });

  it("abre com os filtros que estão na URL", async () => {
    await openAt("/traffic?method=GET");

    expect(targets()).toEqual(["/users"]);
    expect(within(filters()).getByRole("combobox", { name: "Método" })).toHaveProperty("value", "GET");
  });

  it("trata um valor desconhecido na URL como todos", async () => {
    await openAt("/traffic?status=999&backend=localhost:9999");

    expect(targets()).toHaveLength(3);
  });

  it("avisa quando nenhuma troca passa nos filtros", async () => {
    await openAt();

    typeSearch("/nada");

    expect(screen.getByText(/Nenhuma troca com estes filtros/)).toBeDefined();
  });

  it("filtra também as trocas que chegam depois", async () => {
    await openAt("/traffic?status=5xx");

    page.receive(request("4", "GET", "/health"));

    expect(targets()).toEqual(["/api/Orders/retry"]);
  });

  it("não oferece o filtro de backend nas rotas da aplicação", async () => {
    page = new TrafficPageHarness();
    await page.connectWith(EXCHANGES);

    expect(within(filters()).queryByRole("combobox", { name: "Backend" })).toBeNull();
  });
});
