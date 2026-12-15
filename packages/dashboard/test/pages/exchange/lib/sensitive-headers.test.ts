import { describe, expect, it } from "vitest";

import { isSensitiveHeader, maskValue } from "../../../../src/pages/exchange/lib/sensitive-headers";

describe("isSensitiveHeader", () => {
  it.each(["authorization", "proxy-authorization", "cookie", "set-cookie", "Set-Cookie"])("protege o %s", (name) => {
    expect(isSensitiveHeader(name)).toBe(true);
  });

  it("deixa à vista os que não carregam credenciais", () => {
    expect(isSensitiveHeader("content-type")).toBe(false);
  });
});

describe("maskValue", () => {
  it("mantém o esquema da credencial e esconde o resto", () => {
    expect(maskValue("Bearer segredo")).toBe("Bearer ••••••••");
  });

  it.each(["sessao=segredo", "segredo", "Bearer", "segredo com-espaco"])("esconde inteiro o valor sem um esquema conhecido: %s", (value) => {
    expect(maskValue(value)).toBe("••••••••");
  });

  it("não revela o tamanho do segredo", () => {
    expect(maskValue("a")).toBe(maskValue("a".repeat(100)));
  });
});
