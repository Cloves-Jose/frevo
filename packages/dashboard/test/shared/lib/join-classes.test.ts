import { describe, expect, it } from "vitest";

import { joinClasses } from "../../../src/shared/lib";

describe("joinClasses", () => {
  it("junta as classes com um espaço", () => {
    expect(joinClasses("flex", "h-10")).toBe("flex h-10");
  });

  it("deixa de fora a classe de um estado que não vale", () => {
    const active = false;

    expect(joinClasses("item", active && "item-active", undefined)).toBe("item");
  });

  it("não deixa espaços sobrando por uma classe vazia", () => {
    expect(joinClasses("", "item", "")).toBe("item");
  });

  it("devolve vazio sem nenhuma classe", () => {
    expect(joinClasses()).toBe("");
  });
});
