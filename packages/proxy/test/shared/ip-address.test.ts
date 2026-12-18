import { describe, expect, it } from "vitest";
import { parseIpAddress } from "../../src/shared/ip-address.js";
import { saying } from "../support/language.js";

describe("parseIpAddress", () => {
  it.each(["127.0.0.1", "0.0.0.0", "::", "::1"])("aceita %s", (text) => {
    expect(parseIpAddress(text)).toEqual({ ok: true, value: text });
  });

  it.each(["localhost", "256.0.0.1", "127.0.0.1:8081", ""])('recusa "%s"', (text) => {
    expect(parseIpAddress(text)).toEqual({ ok: false, error: saying(`Endereço IP inválido: "${text}"`) });
  });
});
