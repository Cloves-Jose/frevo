// Os dois temas do design system. O escuro é o padrão: o atributo só muda alguma coisa quando pede o claro.
export const THEME = {
    DARK: "dark",
    LIGHT: "light",
} as const;

export type Theme = (typeof THEME)[keyof typeof THEME];

// O public/theme-init.js lê esta mesma chave antes da primeira pintura; o teste dele confere que as duas não se separam.
export const THEME_STORAGE_KEY = "frevo-theme";

export function readAppliedTheme(): Theme {
    return document.documentElement.dataset.theme === THEME.LIGHT ? THEME.LIGHT : THEME.DARK;
}

export function oppositeOf(theme: Theme): Theme {
    return theme === THEME.DARK ? THEME.LIGHT : THEME.DARK;
}

// Aplica o tema na página e o guarda para a próxima visita.
export function applyAndStoreTheme(theme: Theme): void {
    document.documentElement.dataset.theme = theme;
    storeTheme(theme);
}

// Sem armazenamento (navegação privada, cota cheia), o tema ainda vale até a página recarregar.
function storeTheme(theme: Theme): void {
    try {
        localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
        return;
    }
}
