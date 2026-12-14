import { describe, expect, it } from "vitest";

import { pluralize } from "../../../src/shared/lib";

describe("pluralize", () => {
  const forms = { one: "conexão", other: "conexões" };

  it("usa o singular para um", () => {
    expect(pluralize(1, forms)).toBe("conexão");
  });

  it("usa o plural para zero e para mais de um", () => {
    expect([0, 2].map((count) => pluralize(count, forms))).toEqual(["conexões", "conexões"]);
  });
});
