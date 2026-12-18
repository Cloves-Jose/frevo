import { chooseLocale, FALLBACK_LOCALE, LOCALE } from "@frevo/events";
import { describe, expect, it } from "vitest";
import { parseLanguage } from "../../src/shared/language.js";
import { saying } from "../support/language.js";

describe("parseLanguage", () => {
  it.each([
    { text: "pt-BR", locale: LOCALE.PT_BR },
    { text: "pt", locale: LOCALE.PT_BR },
    { text: "EN", locale: LOCALE.EN },
    { text: "es-MX", locale: LOCALE.ES },
  ])("lê $text como $locale", ({ text, locale }) => {
    expect(parseLanguage(text)).toEqual({ ok: true, value: locale });
  });

  it.each(["fr", "", "português"])('recusa "%s", dizendo quais existem', (text) => {
    expect(parseLanguage(text)).toEqual({ ok: false, error: saying(`Idioma desconhecido: "${text}". Use pt-BR, en ou es`) });
  });
});

describe("chooseLocale", () => {
  it("escolhe o primeiro idioma da lista que o frevo fala", () => {
    expect(chooseLocale(["fr-FR", "es-AR", "pt-BR"])).toBe(LOCALE.ES);
  });

  it.each([{ languages: ["fr-FR", "zh-CN"] }, { languages: [] }])("usa o inglês para $languages", ({ languages }) => {
    expect(chooseLocale(languages)).toBe(FALLBACK_LOCALE);
  });
});
