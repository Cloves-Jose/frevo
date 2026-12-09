import { describe, expect, it } from "vitest";
import { isNonEmpty } from "../../src/shared/non-empty-array.js";

describe("isNonEmpty", () => {
  it("aceita uma lista com um item", () => {
    expect(isNonEmpty(["frevo"])).toBe(true);
  });

  it("recusa a lista vazia", () => {
    expect(isNonEmpty([])).toBe(false);
  });
});
