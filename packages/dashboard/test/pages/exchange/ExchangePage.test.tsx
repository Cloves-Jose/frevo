import {
  CONNECTION_USE,
  ATTEMPT_RESPONDED,
  COMPLETION,
  EXCHANGE_KIND,
  EXCHANGE_PHASE,
  FAILED_HOP,
  PROXY_ERROR,
  RESPONSE_ORIGIN,
  RETAINED_EXCHANGES,
  TUNNEL_CLOSER,
  type ExchangeEvent,
} from "@frevo/events";
import { fireEvent, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { ExchangePageHarness } from "../../support/exchange-page";
import { buildExchange, buildFailedExchange } from "../../support/traffic-snapshot";

const BACKEND = "localhost:3000";
const ANSWERED = { backend: BACKEND, outcome: ATTEMPT_RESPONDED, connection: CONNECTION_USE.NEW } as const;
const TERMINATED = { backend: BACKEND, outcome: PROXY_ERROR.CONNECTION_TERMINATED, connection: CONNECTION_USE.NEW } as const;

let page: ExchangePageHarness;

afterEach(() => {
  page.stop();
});

async function open(exchange: ExchangeEvent): Promise<void> {
  page = new ExchangePageHarness(exchange.id);
  await page.connectWith([exchange]);
}

function panel(name: string | RegExp): HTMLElement {
  return screen.getByRole("region", { name });
}

function pageTitle(): string {
  return screen.getByRole("heading", { level: 1 }).textContent ?? "";
}

describe("o detalhe de uma troca", () => {
  it("diz no título a requisição, o status e quem gerou a resposta", async () => {
    const failed = buildFailedExchange("1");
    await open({ ...failed, response: { ...failed.response, status: 502, origin: RESPONSE_ORIGIN.PROXY } });

    expect(pageTitle()).toContain("GET /1");
    expect(pageTitle()).toContain("502");
    expect(pageTitle()).toContain("gerado pelo proxy");
  });

  it("explica a falha, com o que fazer e o id para procurar no log do backend", async () => {
    const failed = buildFailedExchange("1");
    await open({ ...failed, attempts: [TERMINATED], error: { ...failed.error, type: PROXY_ERROR.CONNECTION_TERMINATED } });

    const explanation = panel("O que aconteceu");
    expect(explanation.textContent).toContain("O que fazer:");
    expect(explanation.textContent).toContain("request-1");
    expect(within(explanation).getByRole("link", { name: /Entenda/ }).getAttribute("href")).toContain("502");
  });

  it("explica que o 500 foi simulado, mesmo sem contar como falha do frevo", async () => {
    await open({ ...buildExchange("1"), chaos: { fault: "error" } });

    expect(panel("O que aconteceu").textContent).toContain("Simulado pelo frevo");
  });

  it("não manda procurar no log do backend uma queda simulada", async () => {
    const failed = buildFailedExchange("1");
    await open({ ...failed, attempts: [TERMINATED], error: { ...failed.error, type: PROXY_ERROR.CONNECTION_TERMINATED }, chaos: { fault: "drop" } });

    expect(panel("O que aconteceu").textContent).not.toContain("No log, procure");
  });

  it("não mostra o painel da falha numa troca que deu certo", async () => {
    await open(buildExchange("1"));

    expect(screen.queryByRole("region", { name: "O que aconteceu" })).toBeNull();
    expect(panel("Linha do tempo")).toBeDefined();
  });

  it("explica o bloqueio do navegador numa resposta que deu certo", async () => {
    const exchange = buildExchange("1");
    await open({ ...exchange, request: { ...exchange.request!, headers: [["host", "localhost:8080"], ["origin", "http://localhost:5173"]] } });

    expect(panel("Bloqueada pelo navegador (CORS)").textContent).toContain("http://localhost:5173");
  });

  it("lista as tentativas só quando houve mais de uma", async () => {
    const refused = { backend: "localhost:3001", outcome: PROXY_ERROR.CONNECTION_REFUSED, connection: CONNECTION_USE.NEW } as const;
    await open({ ...buildExchange("1"), attempts: [refused, ANSWERED] });

    const attempts = within(panel("Tentativas")).getAllByRole("listitem").map((item) => item.textContent);
    expect(attempts).toEqual(["localhost:3001 recusou a conexão", "localhost:3000 respondeu"]);
  });

  it("diz, na lista de tentativas, qual conexão foi reaproveitada e quanto a nova levou para abrir", async () => {
    const reused = { ...TERMINATED, connection: CONNECTION_USE.REUSED, connectMs: 0 };
    await open({ ...buildExchange("1"), attempts: [reused, { ...ANSWERED, connectMs: 3 }] });

    const attempts = within(panel("Tentativas")).getAllByRole("listitem").map((item) => item.textContent);
    expect(attempts[0]).toContain("· conexão reaproveitada");
    expect(attempts[1]).toContain("· conexão aberta em 3 ms");
  });

  it("explica por que o backend pode ter visto a requisição duas vezes", async () => {
    await open({ ...buildExchange("1"), attempts: [{ ...ANSWERED, connection: CONNECTION_USE.REPLACED, connectMs: 3 }] });

    expect(panel("Linha do tempo").textContent).toContain("ela pode aparecer duas vezes");
  });

  it("não fala em repetição quando a conexão serviu", async () => {
    await open({ ...buildExchange("1"), attempts: [{ ...ANSWERED, connection: CONNECTION_USE.REUSED, connectMs: 0 }] });

    expect(panel("Linha do tempo").textContent).not.toContain("duas vezes");
  });

  it("diz ao leitor de tela em que passo a troca falhou", async () => {
    await open({ ...buildFailedExchange("1"), attempts: [TERMINATED], timings: { connectMs: 1, sentMs: 2, firstByteMs: 41, totalMs: 42 } });

    const failedStep = within(panel("Linha do tempo")).getAllByRole("listitem").find((step) => step.textContent?.includes("a falha foi aqui"));
    expect(failedStep?.textContent).toContain("Espera pela resposta");
  });

  it("mostra que o backend não respondeu, ao lado do que o cliente recebeu", async () => {
    await open({ ...buildFailedExchange("1"), attempts: [TERMINATED] });

    expect(panel("Resposta do backend").textContent).toContain("Nenhuma resposta válida recebida");
    expect(panel("Resposta enviada ao cliente").textContent).toContain("200 OK");
  });

  it("não fala do backend numa troca das rotas da aplicação", async () => {
    await open(buildExchange("1"));

    expect(screen.queryByRole("region", { name: "Resposta do backend" })).toBeNull();
    expect(screen.queryByText("Do frevo para o backend")).toBeNull();
  });

  it("numa recusa da conexão, mostra a primeira linha no lugar dos cabeçalhos, sem o comando curl", async () => {
    const { request: _, ...refused } = buildFailedExchange("1");
    const error = { ...refused.error, type: PROXY_ERROR.HTTP_REQUEST_ERROR, hop: FAILED_HOP.CLIENT_FREVO, status: 400 };
    await open({ ...refused, error, received: { firstLine: "GET / HTTP/9.9", bytes: 20 } });

    expect(panel("O que chegou do cliente").textContent).toContain("GET / HTTP/9.9");
    expect(screen.queryByRole("region", { name: /Cabeçalhos da requisição/ })).toBeNull();
    expect(screen.queryByRole("button", { name: "Copiar como curl" })).toBeNull();
  });

  it("mostra os totais de um WebSocket encerrado", async () => {
    const tunnel = { bytesToBackend: 10, bytesToClient: 20, closedBy: TUNNEL_CLOSER.BACKEND };
    const outcome = { completion: COMPLETION.COMPLETE, bodyBytes: 0, tunnel };
    await open({ ...buildExchange("1"), kind: EXCHANGE_KIND.WEBSOCKET, attempts: [ANSWERED], outcome });

    expect(panel("Resumo").textContent).toContain("Fechado porbackend");
    expect(panel("Resposta enviada ao cliente").textContent).toContain("virou um túnel");
  });
});

describe("a troca enquanto a tela está aberta", () => {
  it("passa de em andamento para terminada quando o fim chega", async () => {
    await open(buildExchange("1"));
    expect(panel("Linha do tempo").textContent).toContain("em andamento");

    page.receive({ ...buildExchange("1", EXCHANGE_PHASE.FINISHED), timings: { firstByteMs: 1, totalMs: 9 } });

    expect(panel("Linha do tempo").textContent).toContain("9 ms no total");
  });

  it("continua na tela depois de sair das que o servidor guarda", async () => {
    await open(buildExchange("1"));

    for (let id = 2; id <= RETAINED_EXCHANGES + 1; id++) page.receive(buildExchange(String(id)));

    expect(page.dashboard.state().traffic?.exchanges.some(({ id }) => id === "1")).toBe(false);
    expect(pageTitle()).toContain("GET /1");
  });

  it("não é trocada por outra com o mesmo id, de um frevo que reiniciou", async () => {
    await open(buildExchange("1"));

    const other = buildExchange("1");
    page.receive({ ...other, requestId: "outra", request: { ...other.request!, target: "/outra" } });

    expect(pageTitle()).toContain("GET /1");
  });

  it("explica que a troca não está mais guardada, com o caminho para a lista", async () => {
    page = new ExchangePageHarness("42");
    await page.connectWith([buildExchange("1")]);

    expect(screen.getByText(/não está mais guardada/)).toBeDefined();
    expect(screen.getByRole("link", { name: "Ver o tráfego ao vivo" })).toBeDefined();
  });

  it("espera o frevo antes de dizer que a troca não existe", () => {
    page = new ExchangePageHarness("1");

    expect(screen.getByText("Aguardando o frevo.")).toBeDefined();
  });
});

describe("o caminho de volta", () => {
  it("mantém os filtros que a lista tinha", () => {
    page = new ExchangePageHarness("1", { listSearch: "?status=5xx" });

    fireEvent.click(screen.getByRole("link", { name: "Tráfego ao vivo" }));

    expect(page.router.state.location).toMatchObject({ pathname: "/traffic", search: "?status=5xx" });
  });

  it("leva à lista sem filtros quem chegou por um link direto", () => {
    page = new ExchangePageHarness("1");

    expect(screen.getByRole("link", { name: "Tráfego ao vivo" }).getAttribute("href")).toBe("/traffic");
  });
});
