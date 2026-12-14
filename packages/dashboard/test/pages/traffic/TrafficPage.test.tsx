import {
  COMPLETION,
  EXCHANGE_KIND,
  EXCHANGE_PHASE,
  FAILED_HOP,
  PROXY_ERROR,
  RESPONSE_ORIGIN,
  STREAM_EVENT,
  type ExchangeEvent,
} from "@frevo/events";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { TrafficConnectionContext } from "../../../src/entities/traffic";
import { TrafficPage } from "../../../src/pages/traffic";
import { FakeDashboard } from "../../support/fake-dashboard";
import { buildExchange, buildSnapshot } from "../../support/traffic-snapshot";

// Montado no horário local, para o teste dar o mesmo resultado em qualquer fuso.
const STARTED_AT = new Date(2026, 11, 14, 14, 4, 15, 481).toISOString();
const SCROLLED_HEIGHT = 1000;

let dashboard: FakeDashboard;
let nextPosition = 1;

function renderPage(): void {
  dashboard = new FakeDashboard();
  nextPosition = 1;
  render(
    <TrafficConnectionContext value={dashboard.connection}>
      <TrafficPage />
    </TrafficConnectionContext>,
  );
}

async function connectWith(exchanges: ExchangeEvent[]): Promise<void> {
  dashboard.respondNext(buildSnapshot({ exchanges }));
  dashboard.connection.start();
  await waitFor(() => expect(dashboard.sources.opened).toHaveLength(1));
}

function receive(exchange: ExchangeEvent): void {
  act(() => dashboard.stream().emit(STREAM_EVENT.EXCHANGE, exchange, String(nextPosition++)));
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

// As linhas do corpo da tabela, sem a do cabeçalho, cada uma como o texto das células.
function bodyRows(): string[][] {
  return within(screen.getByRole("table"))
    .getAllByRole("row")
    .slice(1)
    .map((row) => within(row).getAllByRole("cell").map((cell) => cell.textContent ?? ""));
}

function targets(): string[] {
  return bodyRows().map((cells) => cells[2] ?? "");
}

function listArea(): HTMLElement {
  return screen.getByRole("region", { name: "Lista de trocas" });
}

// O jsdom não calcula layout: a área ganha uma altura de conteúdo e uma rolagem que o componente pode mudar.
function giveScrollableHeight(area: HTMLElement, scrollTop: number): void {
  Object.defineProperty(area, "scrollHeight", { configurable: true, value: SCROLLED_HEIGHT });
  Object.defineProperty(area, "clientHeight", { configurable: true, value: 300 });
  Object.defineProperty(area, "scrollTop", { configurable: true, writable: true, value: scrollTop });
}

function scrollUp(area: HTMLElement): void {
  area.scrollTop = 100;
  fireEvent.scroll(area);
}

afterEach(() => {
  dashboard.connection.stop();
});

describe("TrafficPage", () => {
  describe("estados sem trocas", () => {
    it("avisa que espera o frevo antes do primeiro snapshot", () => {
      renderPage();

      expect(screen.getByText("Aguardando o frevo.")).toBeDefined();
    });

    it("mostra como gerar a primeira troca quando nenhuma passou pelo frevo", async () => {
      renderPage();

      await connectWith([]);

      expect(screen.getByText("curl http://localhost:8080/")).toBeDefined();
    });

    it("avisa que a lista fica parada enquanto reconecta", async () => {
      renderPage();
      await connectWith([finished("1")]);

      act(() => dashboard.stream().interrupt());

      expect(screen.getByRole("status").textContent).toContain("Reconectando ao frevo");
    });
  });

  describe("colunas", () => {
    it("mostra hora com milissegundos, método, caminho, status, backend, duração, tamanho e tipo", async () => {
      renderPage();

      await connectWith([finished("users")]);

      expect(bodyRows()).toEqual([["14:04:15,481", "GET", "/users", "200", "localhost:3000", "23 ms", "4,1 KiB", "HTTP"]]);
    });

    it("mostra uma troca que ainda não terminou como em andamento, sem o tamanho", async () => {
      renderPage();

      await connectWith([{ ...buildExchange("events"), kind: EXCHANGE_KIND.STREAM }]);

      expect(bodyRows()[0]?.slice(5)).toEqual(["em andamento", "—", "Stream"]);
    });

    it("marca a resposta gerada pelo proxy, sem backend", async () => {
      renderPage();
      const badGateway = {
        ...finished("orders"),
        response: { ...finished("orders").response, status: 502, origin: RESPONSE_ORIGIN.PROXY },
        error: { type: PROXY_ERROR.CONNECTION_REFUSED, origin: RESPONSE_ORIGIN.PROXY, hop: FAILED_HOP.FREVO_BACKEND, status: 502 },
      };
      const { backend: _none, ...withoutBackend } = badGateway;

      await connectWith([withoutBackend]);

      expect(bodyRows()[0]?.slice(3, 5)).toEqual(["502proxy", "—"]);
    });

    it("mostra a primeira linha de uma recusa da conexão no lugar do caminho", async () => {
      renderPage();
      const { request: _absent, backend: _none, ...refused } = finished("1");
      const badRequest = {
        ...refused,
        received: { firstLine: "isto não é HTTP", bytes: 19 },
        response: { ...refused.response, status: 400, origin: RESPONSE_ORIGIN.CONNECTION },
      };

      await connectWith([badRequest]);

      expect(bodyRows()[0]?.slice(1, 4)).toEqual(["—", "isto não é HTTP", "400conexão"]);
    });

    it("marca como interrompida a resposta que falhou no meio do corpo, mesmo com 200", async () => {
      renderPage();
      const cut = { ...finished("download"), outcome: { completion: COMPLETION.INTERRUPTED, bodyBytes: 512 } };

      await connectWith([cut]);

      expect(bodyRows()[0]?.[3]).toBe("200interrompida");
    });
  });

  describe("ao vivo", () => {
    it("acrescenta a troca nova embaixo", async () => {
      renderPage();
      await connectWith([finished("1")]);

      receive(finished("2"));

      expect(targets()).toEqual(["/1", "/2"]);
    });

    it("leva a rolagem até a troca nova quando está no fim", async () => {
      renderPage();
      await connectWith([finished("1")]);
      giveScrollableHeight(listArea(), 700);

      receive(finished("2"));

      expect(listArea().scrollTop).toBe(SCROLLED_HEIGHT);
    });

    it("para de seguir o fim quando a pessoa sobe, e oferece voltar a ele", async () => {
      renderPage();
      await connectWith([finished("1")]);
      giveScrollableHeight(listArea(), 700);

      scrollUp(listArea());
      receive(finished("2"));

      expect(listArea().scrollTop).toBe(100);
      expect(screen.getByRole("button", { name: "Ir para o fim" })).toBeDefined();
    });

    it("volta ao fim pelo botão", async () => {
      renderPage();
      await connectWith([finished("1")]);
      giveScrollableHeight(listArea(), 700);
      scrollUp(listArea());

      fireEvent.click(screen.getByRole("button", { name: "Ir para o fim" }));

      expect(listArea().scrollTop).toBe(SCROLLED_HEIGHT);
      expect(screen.queryByRole("button", { name: "Ir para o fim" })).toBeNull();
    });
  });

  describe("ações", () => {
    it("exporta as trocas guardadas pelo servidor em JSON Lines", async () => {
      renderPage();

      await connectWith([finished("1")]);

      expect(screen.getByRole("link", { name: "Exportar" }).getAttribute("href")).toBe("/api/traffic.jsonl");
    });

    it("congela a lista pausada e conta as trocas que chegaram", async () => {
      renderPage();
      await connectWith([finished("1")]);

      fireEvent.click(screen.getByRole("button", { name: "Pausar stream" }));
      receive(finished("2"));

      expect(targets()).toEqual(["/1"]);
      expect(screen.getByRole("status").textContent).toBe("Lista pausada: 1 troca nova chegou desde a pausa.");
    });

    it("volta ao estado mais novo ao retomar", async () => {
      renderPage();
      await connectWith([finished("1")]);
      fireEvent.click(screen.getByRole("button", { name: "Pausar stream" }));
      receive(finished("2"));

      fireEvent.click(screen.getByRole("button", { name: "Retomar stream" }));

      expect(targets()).toEqual(["/1", "/2"]);
    });

    it("limpa a lista, e as trocas novas continuam chegando", async () => {
      renderPage();
      await connectWith([finished("1")]);

      fireEvent.click(screen.getByRole("button", { name: "Limpar" }));
      expect(screen.getByText("Lista limpa. As trocas novas aparecem aqui.")).toBeDefined();
      receive(finished("2"));

      expect(targets()).toEqual(["/2"]);
    });
  });
});
