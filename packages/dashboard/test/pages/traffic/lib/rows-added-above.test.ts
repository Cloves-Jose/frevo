import { describe, expect, it } from "vitest";

import { countRowsAddedAbove } from "../../../../src/pages/traffic/lib/rows-added-above";

const ROWS = [{ id: "5" }, { id: "4" }, { id: "3" }];

describe("countRowsAddedAbove", () => {
  it("conta as linhas que entraram acima da antiga primeira", () => {
    expect(countRowsAddedAbove(ROWS, "3")).toBe(2);
  });

  it("não conta nenhuma quando a primeira continua a mesma", () => {
    expect(countRowsAddedAbove(ROWS, "5")).toBe(0);
  });

  it("não conta nenhuma quando a antiga primeira saiu da lista", () => {
    expect([countRowsAddedAbove(ROWS, "9"), countRowsAddedAbove(ROWS, undefined)]).toEqual([0, 0]);
  });
});
