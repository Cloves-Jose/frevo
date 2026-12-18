import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { LocaleProvider } from "../../../src/app/i18n/LocaleProvider";
import { LanguageSelect, LOCALE_STORAGE_KEY } from "../../../src/features/language-switch";
import { LOCALE, useLocale } from "../../../src/shared/i18n";

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
  document.documentElement.removeAttribute("lang");
});

function ShownLocale() {
  return <output>{useLocale()}</output>;
}

function renderWithBrowserIn(...languages: string[]): void {
  vi.spyOn(navigator, "languages", "get").mockReturnValue(languages);
  render(
    <LocaleProvider>
      <LanguageSelect />
      <ShownLocale />
    </LocaleProvider>,
  );
}

function choose(locale: string): void {
  fireEvent.change(screen.getByRole("combobox"), { target: { value: locale } });
}

function shownLocale(): string | null {
  return screen.getByRole("status").textContent;
}

describe("LocaleProvider", () => {
  it("começa no idioma do navegador", () => {
    renderWithBrowserIn("es-AR");

    expect(shownLocale()).toBe(LOCALE.ES);
  });

  it("prefere a escolha guardada ao idioma do navegador", () => {
    localStorage.setItem(LOCALE_STORAGE_KEY, LOCALE.ES);
    renderWithBrowserIn("pt-BR");

    expect(shownLocale()).toBe(LOCALE.ES);
  });

  it("ignora uma escolha guardada que o painel não conhece", () => {
    localStorage.setItem(LOCALE_STORAGE_KEY, "klingon");
    renderWithBrowserIn("pt-BR");

    expect(shownLocale()).toBe(LOCALE.PT_BR);
  });

  it("usa o idioma do navegador quando o armazenamento está bloqueado", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("bloqueado");
    });
    renderWithBrowserIn("es");

    expect(shownLocale()).toBe(LOCALE.ES);
  });

  it("diz ao navegador e ao leitor de tela em que idioma a página está", () => {
    renderWithBrowserIn("es");
    expect(document.documentElement.lang).toBe(LOCALE.ES);

    choose(LOCALE.EN);
    expect(document.documentElement.lang).toBe(LOCALE.EN);
  });
});

describe("LanguageSelect", () => {
  it("troca o idioma do painel e guarda a escolha", () => {
    renderWithBrowserIn("pt-BR");
    choose(LOCALE.EN);

    expect(shownLocale()).toBe(LOCALE.EN);
    expect(localStorage.getItem(LOCALE_STORAGE_KEY)).toBe(LOCALE.EN);
  });

  it("diz o próprio nome no idioma atual", () => {
    renderWithBrowserIn("pt-BR");
    expect(screen.getByRole("combobox", { name: "Idioma" })).toBeDefined();

    choose(LOCALE.EN);
    expect(screen.getByRole("combobox", { name: "Language" })).toBeDefined();
  });

  it("mostra cada idioma escrito nele mesmo, em qualquer idioma", () => {
    renderWithBrowserIn("es");

    expect(screen.getAllByRole("option").map(({ textContent }) => textContent)).toEqual(["Português", "English", "Español"]);
  });
});
