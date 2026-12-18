import { describe, expect, it } from "vitest";

import { LOCALE } from "../../../src/shared/i18n";
import { mdnCorsUrl, mdnStatusUrl } from "../../../src/shared/lib";

describe("mdnStatusUrl", () => {
  it("leva à edição do idioma do painel", () => {
    expect(mdnStatusUrl(502, LOCALE.PT_BR)).toBe("https://developer.mozilla.org/pt-BR/docs/Web/HTTP/Reference/Status/502");
    expect(mdnStatusUrl(502, LOCALE.EN)).toContain("/en-US/");
  });

  it("leva à edição em inglês quando a página não existe em espanhol", () => {
    expect(mdnStatusUrl(429, LOCALE.ES)).toContain("/en-US/");
    expect(mdnStatusUrl(502, LOCALE.ES)).toContain("/es/");
  });
});

describe("mdnCorsUrl", () => {
  it("leva ao guia de CORS no idioma do painel", () => {
    expect(mdnCorsUrl(LOCALE.ES)).toBe("https://developer.mozilla.org/es/docs/Web/HTTP/Guides/CORS");
  });
});
