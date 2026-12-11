import { render, screen } from "@testing-library/react";
import { createMemoryRouter } from "react-router";
import { RouterProvider } from "react-router/dom";
import { describe, expect, it } from "vitest";

import { APP_ROUTES } from "../../../src/app/routes/app-routes";

function renderAppAt(path: string): void {
  render(<RouterProvider router={createMemoryRouter(APP_ROUTES, { initialEntries: [path] })} />);
}

function pageTitle(): string | null {
  return screen.getByRole("heading", { level: 1 }).textContent;
}

describe("rotas do painel", () => {
  it("abre a visão geral na raiz", () => {
    renderAppAt("/");

    expect(pageTitle()).toBe("Visão geral");
  });

  it("explica o endereço que o painel não conhece, com o caminho de volta", () => {
    renderAppAt("/trafego/42");

    expect(pageTitle()).toBe("Página não encontrada");
    expect(screen.getByRole("link", { name: "Voltar para a visão geral" }).getAttribute("href")).toBe("/");
  });
});
