import { describe, expect, it } from "vitest";

import { LOCALE } from "../../../src/shared/i18n";
import { formatBytes, formatDuration, formatNumber } from "../../../src/shared/lib";

describe("formatNumber", () => {
  it("usa a vírgula decimal e no máximo uma casa", () => {
    expect(formatNumber(42.56, LOCALE.PT_BR)).toBe("42,6");
  });
});

describe("formatNumber em cada idioma", () => {
  it.each([
    { locale: LOCALE.EN, shown: "42.6" },
    { locale: LOCALE.ES, shown: "42,6" },
  ])("usa o separador decimal de $locale", ({ locale, shown }) => {
    expect(formatNumber(42.56, locale)).toBe(shown);
  });
});

describe("formatDuration", () => {
  it("usa milissegundos abaixo de um segundo", () => {
    expect(formatDuration(23, LOCALE.PT_BR)).toBe("23 ms");
  });

  it("usa segundos a partir de um segundo, com uma casa decimal", () => {
    expect(formatDuration(1234, LOCALE.PT_BR)).toBe("1,2 s");
  });
});

describe("formatBytes", () => {
  it("usa bytes abaixo de 1 KiB, inclusive o zero", () => {
    expect([0, 512].map((bytes) => formatBytes(bytes, LOCALE.PT_BR))).toEqual(["0 B", "512 B"]);
  });

  it("usa a maior unidade em potências de 1024", () => {
    expect([4198, 3 * 1024 * 1024].map((bytes) => formatBytes(bytes, LOCALE.PT_BR))).toEqual(["4,1 KiB", "3 MiB"]);
  });
});
