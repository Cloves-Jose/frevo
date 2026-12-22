import { EXCHANGE_KIND, type ExchangeEvent } from "@frevo/events";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { REPLAY_OUTCOME } from "../../../src/shared/api";
import { ExchangePageHarness } from "../../support/exchange-page";
import { buildExchange } from "../../support/traffic-snapshot";

let page: ExchangePageHarness;

afterEach(() => {
  page.stop();
});

async function open(exchange: ExchangeEvent): Promise<void> {
  page = new ExchangePageHarness(exchange.id);
  await page.connectWith([exchange]);
}

function replayButton(): HTMLButtonElement {
  return screen.getByRole("button", { name: "Repetir requisição" });
}

// O aviso ao lado do botão, que o leitor de tela lê junto com ele.
function replayNote(): string {
  const noteId = replayButton().getAttribute("aria-describedby") ?? "";
  return document.getElementById(noteId)?.textContent ?? "";
}

function notReplayable(exchange: ExchangeEvent): ExchangeEvent {
  const { request } = exchange;
  if (request === undefined) {
    throw new Error("A troca de exemplo não tem requisição");
  }
  return { ...exchange, request: { ...request, replayable: false } };
}

describe("repetir a requisição", () => {
  it("pede ao frevo que repita a troca", async () => {
    await open(buildExchange("1"));

    fireEvent.click(replayButton());

    await waitFor(() => expect(page.dashboard.replayExchange).toHaveBeenCalledWith("1"));
  });

  it("avisa que a repetição está em andamento e não deixa pedir outra até a troca nova chegar", async () => {
    await open(buildExchange("1"));
    page.dashboard.replayExchange.mockResolvedValueOnce({ kind: REPLAY_OUTCOME.STARTED, id: "2" });

    fireEvent.click(replayButton());

    await waitFor(() => expect(replayNote()).toContain("Repetindo"));
    expect(replayButton().disabled).toBe(true);
  });

  it("abre o detalhe da troca nova quando ela chega", async () => {
    await open(buildExchange("1"));
    page.dashboard.replayExchange.mockResolvedValueOnce({ kind: REPLAY_OUTCOME.STARTED, id: "2" });
    fireEvent.click(replayButton());
    await waitFor(() => expect(replayNote()).toContain("Repetindo"));

    page.receive({ ...buildExchange("2"), replayOf: "1" });

    await waitFor(() => expect(page.router.state.location.pathname).toBe("/traffic/2"));
  });

  it("diz quando a troca não está mais guardada no frevo", async () => {
    await open(buildExchange("1"));

    fireEvent.click(replayButton());

    await waitFor(() => expect(replayNote()).toContain("não está mais guardada"));
    expect(replayButton().disabled).toBe(false);
  });

  it("diz quando o frevo não respondeu ao pedido", async () => {
    await open(buildExchange("1"));
    page.dashboard.replayExchange.mockRejectedValueOnce(new Error("frevo fora do ar"));

    fireEvent.click(replayButton());

    await waitFor(() => expect(replayNote()).toContain("não respondeu"));
  });

  it("não deixa repetir a requisição que o frevo não guardou, e diz por quê", async () => {
    await open(notReplayable({ ...buildExchange("1"), kind: EXCHANGE_KIND.WEBSOCKET }));

    expect(replayButton().disabled).toBe(true);
    expect(replayNote()).toContain("não guarda");
  });

  it("não oferece a repetição numa recusa da conexão, que não tem requisição", async () => {
    const { request: _request, ...exchange } = buildExchange("1");
    await open({ ...exchange, received: { firstLine: "LIXO", bytes: 4 } });

    expect(screen.queryByRole("button", { name: "Repetir requisição" })).toBeNull();
  });
});

describe("a troca que é uma repetição", () => {
  it("diz de qual troca ela é a repetição, com o link para a original", async () => {
    await open({ ...buildExchange("2"), replayOf: "1" });

    expect(screen.getByRole("link", { name: "Repetição da troca 1" }).getAttribute("href")).toBe("/traffic/1");
  });
});
