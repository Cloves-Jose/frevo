import type { ExchangeEvent } from "@frevo/events";
import { act, fireEvent, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { buildForwarded, ExchangePageHarness } from "../../support/exchange-page";

const SECRET = "Bearer segredo-do-cliente";
const EXCHANGE = buildForwarded(
  "1",
  [["host", "localhost:8080"], ["authorization", SECRET], ["te", "trailers"]],
  [["host", "localhost:8080"], ["authorization", SECRET], ["x-forwarded-for", "127.0.0.1"]],
);

const writeText = vi.fn<(text: string) => Promise<void>>();
let page: ExchangePageHarness;

beforeEach(() => {
  writeText.mockReset().mockResolvedValue(undefined);
  vi.stubGlobal("navigator", Object.assign(Object.create(navigator), { clipboard: { writeText } }));
});

afterEach(() => {
  page.stop();
  vi.unstubAllGlobals();
});

async function open(exchange: ExchangeEvent = EXCHANGE): Promise<void> {
  page = new ExchangePageHarness(exchange.id);
  await page.connectWith([exchange]);
}

function rowOf(header: string): string[] {
  const row = screen.getByRole("rowheader", { name: header }).closest("tr");
  return within(row!).getAllByRole("cell").map((cell) => cell.textContent ?? "");
}

async function copyAsCurl(): Promise<string | undefined> {
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Copiar como curl" })));
  return writeText.mock.lastCall?.[0];
}

describe("os cabeçalhos nos dois saltos", () => {
  it("diz o que aconteceu com cada um, e por quê", async () => {
    await open();

    expect(rowOf("host")).toEqual(["localhost:8080", "localhost:8080", "Igual"]);
    expect(rowOf("te")).toEqual(["trailers", "removido", "Removido · campo de salto por quê"]);
    expect(rowOf("x-forwarded-for")).toEqual(["—", "127.0.0.1", "Adicionado · endereço do cliente"]);
  });

  it("mostra o caminho reescrito", async () => {
    await open({ ...EXCHANGE, request: { ...EXCHANGE.request!, forwarded: { target: "/sem-prefixo", headers: [] } } });

    expect(screen.getByText("/sem-prefixo")).toBeDefined();
  });
});

describe("os cabeçalhos sensíveis", () => {
  it("chegam mascarados à tela inteira", async () => {
    await open();

    expect(document.body.textContent).not.toContain("segredo-do-cliente");
    expect(rowOf("authorization")[0]).toContain("Bearer ••••••••");
  });

  it("aparecem nos dois saltos quando a pessoa pede, e voltam a se esconder", async () => {
    await open();

    fireEvent.click(screen.getByRole("button", { name: "Revelar authorization" }));
    expect(rowOf("authorization").slice(0, 2)).toEqual([`${SECRET}Ocultar`, SECRET]);

    fireEvent.click(screen.getByRole("button", { name: "Ocultar authorization" }));
    expect(document.body.textContent).not.toContain("segredo-do-cliente");
  });

  it("voltam mascarados em outra troca", async () => {
    await open();
    page.receive({ ...EXCHANGE, id: "2", requestId: "request-2" });
    fireEvent.click(screen.getByRole("button", { name: "Revelar authorization" }));

    await act(() => page.router.navigate("/traffic/2"));

    expect(document.body.textContent).not.toContain("segredo-do-cliente");
  });
});

describe("copiar como curl", () => {
  it("leva oculto o que está mascarado, e avisa", async () => {
    await open();

    const command = await copyAsCurl();

    expect(command).toContain("authorization: <oculto>");
    expect(command).not.toContain("segredo-do-cliente");
    expect(screen.getByText("Copiado. Os valores mascarados foram como <oculto>.")).toBeDefined();
  });

  it("leva o valor que a pessoa revelou", async () => {
    await open();
    fireEvent.click(screen.getByRole("button", { name: "Revelar authorization" }));

    expect(await copyAsCurl()).toContain(`authorization: ${SECRET}`);
    expect(screen.getByText("Copiado.")).toBeDefined();
  });

  it("avisa que o corpo ficou de fora", async () => {
    await open({ ...EXCHANGE, request: { ...EXCHANGE.request!, headers: [], bodyBytes: 512 } });
    await copyAsCurl();

    expect(screen.getByText("Copiado. O corpo (512 B) não é gravado e ficou de fora.")).toBeDefined();
  });

  it("diz quando o navegador não deixou copiar", async () => {
    writeText.mockRejectedValue(new Error("sem permissão"));
    await open();
    await copyAsCurl();

    expect(screen.getByText("O navegador não deixou copiar.")).toBeDefined();
  });
});
