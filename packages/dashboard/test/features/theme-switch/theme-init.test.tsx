import { afterEach, describe, expect, it } from "vitest";

import { THEME, THEME_STORAGE_KEY } from "../../../src/features/theme-switch";
import THEME_INIT_SCRIPT from "../../../public/theme-init.js?raw";

// O script roda no <head>, fora do React e do bundle: aqui ele roda como o navegador o rodaria, sobre o DOM do teste.
function runThemeInit(): void {
  new Function(THEME_INIT_SCRIPT)();
}

afterEach(() => {
  delete document.documentElement.dataset.theme;
  localStorage.clear();
});

describe("theme-init.js", () => {
  it("aplica o tema claro guardado pelo botão, pela mesma chave", () => {
    localStorage.setItem(THEME_STORAGE_KEY, THEME.LIGHT);
    runThemeInit();
    expect(document.documentElement.dataset.theme).toBe(THEME.LIGHT);
  });

  it("deixa o tema padrão, o escuro, quando nada foi guardado", () => {
    runThemeInit();
    expect(document.documentElement.dataset.theme).toBeUndefined();
  });

  it("deixa o tema padrão quando o guardado é o escuro", () => {
    localStorage.setItem(THEME_STORAGE_KEY, THEME.DARK);
    runThemeInit();
    expect(document.documentElement.dataset.theme).toBeUndefined();
  });
});
