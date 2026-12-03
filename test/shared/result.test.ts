import { describe, expect, it } from "vitest";
import { combineResults, fail, succeed } from "../../src/shared/result.js";

describe("combineResults", () => {
  it("junta os valores, na ordem, quando todos os resultados são sucesso", () => {
    expect(combineResults([succeed(1), succeed(2), succeed(3)])).toEqual(succeed([1, 2, 3]));
  });

  it("devolve a primeira falha quando algum resultado falhou", () => {
    expect(combineResults([succeed(1), fail("primeira"), fail("segunda")])).toEqual(fail("primeira"));
  });

  it("devolve sucesso com lista vazia quando não há resultados", () => {
    expect(combineResults([])).toEqual(succeed([]));
  });
});
