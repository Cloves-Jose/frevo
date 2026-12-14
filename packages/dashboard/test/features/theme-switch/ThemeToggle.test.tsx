import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { THEME, THEME_STORAGE_KEY, ThemeToggle } from "../../../src/features/theme-switch";

afterEach(() => {
  delete document.documentElement.dataset.theme;
  localStorage.clear();
});

function clickToggle(): void {
  fireEvent.click(screen.getByRole("button"));
}

describe("ThemeToggle", () => {
  it("começa no tema escuro, oferecendo o claro", () => {
    render(<ThemeToggle />);
    expect(screen.getByRole("button", { name: "Ativar tema claro" })).toBeDefined();
  });

  it("começa pelo tema que a página já tem", () => {
    document.documentElement.dataset.theme = THEME.LIGHT;
    render(<ThemeToggle />);
    expect(screen.getByRole("button", { name: "Ativar tema escuro" })).toBeDefined();
  });

  it("aplica o tema claro na página ao ser clicado", () => {
    render(<ThemeToggle />);
    clickToggle();
    expect(document.documentElement.dataset.theme).toBe(THEME.LIGHT);
  });

  it("guarda a escolha para a próxima visita", () => {
    render(<ThemeToggle />);
    clickToggle();
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe(THEME.LIGHT);
  });

  it("volta ao escuro no segundo clique, e passa a oferecer o claro de novo", () => {
    render(<ThemeToggle />);
    clickToggle();
    clickToggle();
    expect(document.documentElement.dataset.theme).toBe(THEME.DARK);
    expect(screen.getByRole("button", { name: "Ativar tema claro" })).toBeDefined();
  });
});
