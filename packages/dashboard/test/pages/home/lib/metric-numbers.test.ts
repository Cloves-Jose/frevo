import { describe, expect, it } from "vitest";

import { countAllErrors, originsWithErrors } from "../../../../src/pages/home/lib/metric-numbers";

const SOME_ERRORS = { backend: 3, proxy: 1, application: 0, connection: 2 };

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
