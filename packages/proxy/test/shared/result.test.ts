import { describe, expect, expectTypeOf, it } from "vitest";
import { combineNamedResults, combineResults, fail, succeed, type Result } from "../../src/shared/result.js";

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

describe("combineNamedResults", () => {
  it("junta os valores nas mesmas chaves quando nenhum falhou", () => {
    expect(combineNamedResults({ port: succeed(3000), host: succeed("localhost") })).toEqual({ ok: true, value: { port: 3000, host: "localhost" } });
  });

  it("devolve a primeira falha, na ordem das chaves", () => {
    expect(combineNamedResults({ port: fail("porta"), host: succeed("localhost"), path: fail("caminho") })).toEqual({ ok: false, error: "porta" });
  });

  it("tipa cada valor pelo resultado da sua chave, mesmo quando ele pode falhar", () => {
    const readPort = (): Result<number, string> => succeed(3000);

    expectTypeOf(combineNamedResults({ port: readPort() })).toEqualTypeOf<Result<{ port: number }, string>>();
  });
});
