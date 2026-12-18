import { describe, expect, it } from "vitest";

import { chooseLocale, isLocale, LOCALE } from "../../../src/shared/i18n";

describe("chooseLocale", () => {
  it.each([
    { preferred: ["pt-BR"], locale: LOCALE.PT_BR },
    { preferred: ["pt-PT", "en"], locale: LOCALE.PT_BR },
    { preferred: ["en-GB"], locale: LOCALE.EN },
    { preferred: ["es-MX"], locale: LOCALE.ES },
    { preferred: ["ES"], locale: LOCALE.ES },
  ])("atende $preferred com $locale", ({ preferred, locale }) => {
    expect(chooseLocale(preferred)).toBe(locale);
  });

  it("segue a ordem de preferência, e pula os idiomas que o painel não fala", () => {
    expect(chooseLocale(["fr-FR", "es-ES", "en"])).toBe(LOCALE.ES);
  });

  it.each([{ preferred: ["zh-CN", "de"] }, { preferred: [] }, { preferred: [""] }])("usa o inglês para $preferred", ({ preferred }) => {
    expect(chooseLocale(preferred)).toBe(LOCALE.EN);
  });
});

describe("isLocale", () => {
  it("só reconhece os idiomas do painel", () => {
    expect(isLocale("es")).toBe(true);
    expect(isLocale("fr")).toBe(false);
    expect(isLocale(null)).toBe(false);
  });
});
