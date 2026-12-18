import { describe, expect, it } from "vitest";
import { parseByteSize } from "../../src/shared/byte-size.js";
import { saying } from "../support/language.js";

describe("parseByteSize", () => {
  it.each([["512kb", 512 * 1024], ["10mb", 10 * 1024 * 1024], ["1MB", 1024 * 1024]])("lê %s em potências de 1024", (text, bytes) => {
    expect(parseByteSize(text)).toEqual({ ok: true, value: bytes });
  });

  it.each(["10", "0mb", "1.5mb", "10 mb", "1gb", ""])('recusa "%s"', (text) => {
    expect(parseByteSize(text)).toEqual({ ok: false, error: saying(`Tamanho inválido: "${text}"`) });
  });
});
