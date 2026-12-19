import { describe, expect, it } from "vitest";
import { parseFlag } from "../../src/shared/flag.js";
import { saying } from "../support/language.js";

describe("parseFlag", () => {
  it.each([["true", true], ["false", false]])("aceita %s", (text, flag) => {
    expect(parseFlag(text)).toEqual({ ok: true, value: flag });
  });

  it.each(["sim", "1", "TRUE", ""])('recusa "%s"', (text) => {
    expect(parseFlag(text)).toEqual({ ok: false, error: saying(`Valor inválido: "${text}"`) });
  });
});
