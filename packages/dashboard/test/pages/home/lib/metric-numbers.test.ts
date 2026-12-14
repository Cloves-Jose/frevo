import { describe, expect, it } from "vitest";

import { countAllErrors, formatMetricNumber, originsWithErrors, pluralize } from "../../../../src/pages/home/lib/metric-numbers";

const SOME_ERRORS = { backend: 3, proxy: 1, application: 0, connection: 2 };

describe("formatMetricNumber", () => {
  it("usa a vírgula decimal e no máximo uma casa", () => {
    expect(formatMetricNumber(42.56)).toBe("42,6");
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

describe("pluralize", () => {
  const forms = { one: "conexão", other: "conexões" };

  it("usa o singular para um", () => {
    expect(pluralize(1, forms)).toBe("conexão");
  });

  it("usa o plural para zero e para mais de um", () => {
    expect([0, 2].map((count) => pluralize(count, forms))).toEqual(["conexões", "conexões"]);
  });
});
