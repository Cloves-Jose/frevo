import { COMPLETION, EXCHANGE_KIND, EXCHANGE_PHASE, FAILED_HOP, PROXY_ERROR, RESPONSE_ORIGIN } from "@frevo/events";
import { act, fireEvent, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { ROW_HEIGHT_PX } from "../../../src/pages/traffic/ui/ExchangeTable";
import { bodyRows, finished, targets, TRAFFIC_PATH, TrafficPageHarness } from "../../support/traffic-page";
import { buildExchange } from "../../support/traffic-snapshot";

const SCROLLED_HEIGHT = 1000;
const SCROLLED_DOWN = 300;

let page: TrafficPageHarness;

function renderPage(): void {
  page = new TrafficPageHarness();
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

// O jsdom não rola nada; a lista virtualizada, ao montar, pede ao navegador a posição em que ela começa.
function simulateScrolling(): () => void {
  const positions = new WeakMap<Element, number>();
  const { prototype } = HTMLElement;
  Object.defineProperty(prototype, "scrollHeight", { configurable: true, get: () => SCROLLED_HEIGHT });
  Object.defineProperty(prototype, "scrollTop", {
    configurable: true,
    get(this: Element) {
      return positions.get(this) ?? 0;
    },
    set(this: Element, top: number) {
      positions.set(this, top);
    },
  });
  Object.defineProperty(prototype, "scrollTo", {
    configurable: true,
    value(this: Element, { top = 0 }: ScrollToOptions) {
      this.scrollTop = top;
    },
  });
  return () => ["scrollHeight", "scrollTop", "scrollTo"].forEach((name) => Reflect.deleteProperty(prototype, name));
}

function scrollDown(area: HTMLElement): void {
  area.scrollTop = SCROLLED_DOWN;
  fireEvent.scroll(area);
}

afterEach(() => {
  page.stop();
});

describe("TrafficPage", () => {
  describe("estados sem trocas", () => {
    it("avisa que espera o frevo antes do primeiro snapshot", () => {
      renderPage();

      expect(screen.getByText("Aguardando o frevo.")).toBeDefined();
    });

    it("mostra como gerar a primeira troca quando nenhuma passou pelo frevo", async () => {
      renderPage();

      await page.connectWith([]);

      expect(screen.getByText("curl http://localhost:8080/")).toBeDefined();
    });

    it("avisa que a lista fica parada enquanto reconecta", async () => {
      renderPage();
      await page.connectWith([finished("1")]);

      act(() => page.dashboard.stream().interrupt());

      expect(screen.getByRole("status").textContent).toContain("Reconectando ao frevo");
    });
  });

  describe("colunas", () => {
    it("mostra hora com milissegundos, método, caminho, status, backend, duração, tamanho e tipo", async () => {
      renderPage();

      await page.connectWith([finished("users")]);

      expect(bodyRows()).toEqual([["14:04:15,481", "GET", "/users", "200", "localhost:3000", "23 ms", "4,1 KiB", "HTTP"]]);
    });

    it("mostra uma troca que ainda não terminou como em andamento, sem o tamanho", async () => {
      renderPage();

      await page.connectWith([{ ...buildExchange("events"), kind: EXCHANGE_KIND.STREAM }]);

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

      await page.connectWith([withoutBackend]);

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

      await page.connectWith([badRequest]);

      expect(bodyRows()[0]?.slice(1, 4)).toEqual(["—", "isto não é HTTP", "400conexão"]);
    });

    it("marca como interrompida a resposta que falhou no meio do corpo, mesmo com 200", async () => {
      renderPage();
      const cut = { ...finished("download"), outcome: { completion: COMPLETION.INTERRUPTED, bodyBytes: 512 } };

      await page.connectWith([cut]);

      expect(bodyRows()[0]?.[3]).toBe("200interrompida");
    });
  });

  it("marca a resposta que o navegador bloqueia por CORS, mesmo com 200", async () => {
    renderPage();
    const exchange = finished("1");

    await page.connectWith([{ ...exchange, request: { ...exchange.request!, headers: [["origin", "http://localhost:5173"]] } }]);

    expect(bodyRows()[0]?.[3]).toBe("200CORS");
  });

  it("marca a resposta em que o chaos agiu", async () => {
    renderPage();

    await page.connectWith([{ ...finished("1"), chaos: { latencyMs: 200 } }]);

    expect(bodyRows()[0]?.[3]).toBe("200chaos");
  });

  describe("ao vivo", () => {
    it("acrescenta a troca nova em cima", async () => {
      renderPage();
      await page.connectWith([finished("1")]);

      page.receive(finished("2"));

      expect(targets()).toEqual(["/2", "/1"]);
    });

    it("abre no topo quando a tela é aberta pelo menu, com as trocas já carregadas", async () => {
      const restoreScrolling = simulateScrolling();
      page = new TrafficPageHarness(`${TRAFFIC_PATH}/outra`);
      await page.connectWith([finished("e1"), finished("e2")]);

      await act(() => page.router.navigate(TRAFFIC_PATH));

      expect(listArea().scrollTop).toBe(0);
      restoreScrolling();
    });

    it("leva a rolagem ao topo, onde está a troca nova, quando a pessoa está nele", async () => {
      renderPage();
      await page.connectWith([finished("1")]);
      giveScrollableHeight(listArea(), 6);

      page.receive(finished("2"));

      expect(listArea().scrollTop).toBe(0);
    });

    it("mantém paradas as linhas à vista quando a pessoa desceu, e oferece voltar ao topo", async () => {
      renderPage();
      await page.connectWith([finished("1")]);
      giveScrollableHeight(listArea(), 0);

      scrollDown(listArea());
      page.receive(finished("2"));
      page.receive(finished("3"));

      expect(listArea().scrollTop).toBe(SCROLLED_DOWN + 2 * ROW_HEIGHT_PX);
      expect(screen.getByRole("button", { name: "Ir para o topo" })).toBeDefined();
    });

    it("não mexe na rolagem quando uma troca à vista termina", async () => {
      renderPage();
      await page.connectWith([{ ...finished("1"), phase: EXCHANGE_PHASE.STARTED }]);
      giveScrollableHeight(listArea(), 0);

      scrollDown(listArea());
      page.receive(finished("1"));

      expect(listArea().scrollTop).toBe(SCROLLED_DOWN);
    });

    it("volta ao topo pelo botão", async () => {
      renderPage();
      await page.connectWith([finished("1")]);
      giveScrollableHeight(listArea(), 0);
      scrollDown(listArea());

      fireEvent.click(screen.getByRole("button", { name: "Ir para o topo" }));

      expect(listArea().scrollTop).toBe(0);
      expect(screen.queryByRole("button", { name: "Ir para o topo" })).toBeNull();
    });
  });

  describe("lista longa", () => {
    it("só desenha as linhas que cabem na área, e diz ao leitor de tela quantas há", async () => {
      renderPage();

      await page.connectWith(Array.from({ length: 500 }, (_, index) => finished(String(index))));

      expect(bodyRows().length).toBeLessThan(50);
      expect(screen.getByRole("table").getAttribute("aria-rowcount")).toBe("501");
    });
  });

  describe("ações", () => {
    it("exporta as trocas guardadas pelo servidor em JSON Lines", async () => {
      renderPage();

      await page.connectWith([finished("1")]);

      expect(screen.getByRole("link", { name: "Exportar" }).getAttribute("href")).toBe("/api/traffic.jsonl");
    });

    it("congela a lista pausada e conta as trocas que chegaram", async () => {
      renderPage();
      await page.connectWith([finished("1")]);

      fireEvent.click(screen.getByRole("button", { name: "Pausar stream" }));
      page.receive(finished("2"));

      expect(targets()).toEqual(["/1"]);
      expect(screen.getByRole("status").textContent).toBe("Lista pausada: 1 troca nova chegou desde a pausa.");
    });

    it("volta ao estado mais novo ao retomar", async () => {
      renderPage();
      await page.connectWith([finished("1")]);
      fireEvent.click(screen.getByRole("button", { name: "Pausar stream" }));
      page.receive(finished("2"));

      fireEvent.click(screen.getByRole("button", { name: "Retomar stream" }));

      expect(targets()).toEqual(["/2", "/1"]);
    });

    it("limpa a lista, e as trocas novas continuam chegando", async () => {
      renderPage();
      await page.connectWith([finished("1")]);

      fireEvent.click(screen.getByRole("button", { name: "Limpar" }));
      expect(screen.getByText("Lista limpa. As trocas novas aparecem aqui.")).toBeDefined();
      page.receive(finished("2"));

      expect(targets()).toEqual(["/2"]);
    });
  });
});
