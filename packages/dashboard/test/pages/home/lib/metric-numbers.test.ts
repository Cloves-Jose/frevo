import { describe, expect, it } from "vitest";

import { countAllErrors, describeLatency, originsWithErrors } from "../../../../src/pages/home/lib/metric-numbers";
import { LOCALE } from "../../../../src/shared/i18n";

const SOME_ERRORS = { backend: 3, proxy: 1, application: 0, connection: 2 };

describe("describeLatency", () => {
  it.each([
    { milliseconds: 4.26, amount: "4,3", unit: "ms" },
    { milliseconds: 28.14, amount: "28", unit: "ms" },
    { milliseconds: 352.7, amount: "353", unit: "ms" },
    { milliseconds: 999.4, amount: "999", unit: "ms" },
    { milliseconds: 999.6, amount: "1", unit: "s" },
    { milliseconds: 1234, amount: "1,2", unit: "s" },
    { milliseconds: 12_340, amount: "12", unit: "s" },
    { milliseconds: 125_400, amount: "125", unit: "s" },
  ])("mostra $milliseconds ms como $amount $unit", ({ milliseconds, amount, unit }) => {
    expect(describeLatency(milliseconds, LOCALE.PT_BR)).toEqual({ amount, unit });
  });
});

describe("countAllErrors", () => {
  it("soma os erros de todas as origens", () => {
    expect(countAllErrors(SOME_ERRORS)).toBe(6);
  });
});

describe("originsWithErrors", () => {
  it("deixa de fora as origens sem erro, na ordem do contrato", () => {
    expect(originsWithErrors(SOME_ERRORS)).toEqual([
      { origin: "backend", count: 3 },
      { origin: "proxy", count: 1 },
      { origin: "connection", count: 2 },
    ]);
  });
});
