import { fireEvent, render, screen, within } from "@testing-library/react";
import { createMemoryRouter } from "react-router";
import { RouterProvider } from "react-router/dom";
import { describe, expect, it } from "vitest";

import { APP_ROUTES } from "../../../src/app/routes/app-routes";
import { TrafficConnectionContext } from "../../../src/entities/traffic";
import { LOCALE, LocaleContext } from "../../../src/shared/i18n";
import { FakeDashboard } from "../../support/fake-dashboard";

// A conexão nunca começa: as rotas só precisam de uma para a sidebar ler o estado.
function renderAppAt(path: string): void {
  render(
    <TrafficConnectionContext value={new FakeDashboard().connection}>
      <RouterProvider router={createMemoryRouter(APP_ROUTES, { initialEntries: [path] })} />
    </TrafficConnectionContext>,
  );
}

function renderEnglishAppAt(path: string): void {
  render(
    <LocaleContext value={{ locale: LOCALE.EN, chooseLocale: () => undefined }}>
      <TrafficConnectionContext value={new FakeDashboard().connection}>
        <RouterProvider router={createMemoryRouter(APP_ROUTES, { initialEntries: [path] })} />
      </TrafficConnectionContext>
    </LocaleContext>,
  );
}

function pageTitle(): string | null {
  return screen.getByRole("heading", { level: 1 }).textContent;
}

describe("rotas do painel", () => {
  it("abre a visão geral na raiz", () => {
    renderAppAt("/");

    expect(pageTitle()).toBe("Visão geral");
  });

  it("abre o tráfego ao vivo no endereço dele", () => {
    renderAppAt("/traffic");

    expect(pageTitle()).toBe("Tráfego ao vivo");
  });

  it("abre o detalhe de uma troca pelo id dela", () => {
    renderAppAt("/traffic/42");

    expect(pageTitle()).toBe("Troca 42");
  });

  it("explica o endereço que o painel não conhece, com o caminho de volta", () => {
    renderAppAt("/trafego/42");

    expect(pageTitle()).toBe("Página não encontrada");
    expect(screen.getByRole("link", { name: "Voltar para a visão geral" }).getAttribute("href")).toBe("/");
  });

  it("mostra o resumo das métricas na visão geral", () => {
    renderAppAt("/");

    expect(within(screen.getByRole("main")).getByText("Requisições por segundo")).toBeDefined();
  });

  it("troca a tela dentro da moldura ao seguir um link", () => {
    renderAppAt("/trafego/42");

    fireEvent.click(screen.getByRole("link", { name: "Voltar para a visão geral" }));

    expect(within(screen.getByRole("main")).getByRole("heading", { level: 1 }).textContent).toBe("Visão geral");
  });
});

describe("rotas do painel em outro idioma", () => {
  it.each([
    { path: "/", title: "Overview" },
    { path: "/traffic", title: "Live traffic" },
    { path: "/traffic/42", title: "Exchange 42" },
    { path: "/trafego", title: "Page not found" },
  ])("mostra $path em inglês", ({ path, title }) => {
    renderEnglishAppAt(path);

    expect(pageTitle()).toBe(title);
    expect(screen.getByRole("main").textContent).not.toMatch(/[áéíóúãõç]/);
  });
});
