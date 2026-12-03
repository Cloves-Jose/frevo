import { describe, expect, it } from "vitest";
import { findContentType } from "../../src/static/mime-types.js";

describe("findContentType", () => {
  it.each([
    { file: "index.html", type: "text/html; charset=utf-8" },
    { file: "site.css", type: "text/css; charset=utf-8" },
    { file: "app.js", type: "text/javascript; charset=utf-8" },
    { file: "module.mjs", type: "text/javascript; charset=utf-8" },
    { file: "dados.json", type: "application/json" },
    { file: "logo.svg", type: "image/svg+xml" },
    { file: "foto.png", type: "image/png" },
    { file: "foto.jpeg", type: "image/jpeg" },
    { file: "fonte.woff2", type: "font/woff2" },
  ])("identifica $file como $type", ({ file, type }) => {
    expect(findContentType(file)).toBe(type);
  });

  it("ignora maiúsculas na extensão", () => {
    expect(findContentType("LOGO.PNG")).toBe("image/png");
  });

  it("usa a última extensão de um nome com vários pontos", () => {
    expect(findContentType("app.min.js")).toBe("text/javascript; charset=utf-8");
  });

  it("olha só o nome do arquivo, não as pastas do caminho", () => {
    expect(findContentType("/pasta.html/arquivo.css")).toBe("text/css; charset=utf-8");
  });

  it.each([
    { scenario: "extensão desconhecida", file: "dados.xyz" },
    { scenario: "arquivo sem extensão", file: "LICENSE" },
    { scenario: "arquivo oculto sem extensão", file: ".env" },
  ])("usa application/octet-stream para $scenario, que o navegador baixa em vez de interpretar", ({ file }) => {
    expect(findContentType(file)).toBe("application/octet-stream");
  });
});
