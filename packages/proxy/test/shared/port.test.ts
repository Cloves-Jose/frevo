import { describe, expect, it } from "vitest";
import { parsePort } from "../../src/shared/port.js";
import { saying } from "../support/language.js";

describe("parsePort", () => {
  it.each([["1", 1], ["8080", 8080], ["65535", 65_535]])("aceita %s", (text, port) => {
    expect(parsePort(text)).toEqual({ ok: true, value: port });
  });

  it.each(["0", "65536", "-1", "80a", "8080.5", ""])('recusa "%s"', (text) => {
    expect(parsePort(text)).toEqual({ ok: false, error: saying(`Porta inválida: "${text}"`) });
  });
});
