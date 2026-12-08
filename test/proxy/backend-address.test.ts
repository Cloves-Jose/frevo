import { describe, expect, it } from "vitest";
import { parseBackendAddress, serializeAuthority } from "../../src/proxy/backend-address.js";

describe("parseBackendAddress", () => {
  it.each(["localhost:3000", "http://localhost:3000", "3000", " localhost:3000 ", "http://localhost:3000/"])("entende %s", (text) => {
    expect(parseBackendAddress(text)).toEqual({ ok: true, value: { host: "localhost", port: 3000 } });
  });

  it("usa a porta 80 quando ela não é informada", () => {
    expect(parseBackendAddress("api.local")).toEqual({ ok: true, value: { host: "api.local", port: 80 } });
  });

  it.each([
    { scenario: "um endereço que não é um URL", text: "localhost:porta" },
    { scenario: "um backend HTTPS", text: "https://localhost:3000" },
    { scenario: "um caminho, que seria ignorado", text: "localhost:3000/api" },
    { scenario: "uma query", text: "localhost:3000?x=1" },
  ])("recusa $scenario", ({ text }) => {
    expect(parseBackendAddress(text).ok).toBe(false);
  });
});

describe("serializeAuthority", () => {
  it("junta host e porta como no cabeçalho Host", () => {
    expect(serializeAuthority({ host: "localhost", port: 3000 })).toBe("localhost:3000");
  });
});
