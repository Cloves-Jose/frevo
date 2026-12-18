import { chooseLocale, isLocale, type Locale } from "../../../shared/i18n";

export const LOCALE_STORAGE_KEY = "frevo-locale";

// O idioma escolhido numa visita anterior ou, sem escolha, o do navegador.
export function readPreferredLocale(): Locale {
    const stored = readStoredLocale();
    return isLocale(stored) ? stored : chooseLocale(navigator.languages);
}

// Sem armazenamento (navegação privada, bloqueado), vale o idioma do navegador.
function readStoredLocale(): string | null {
    try {
        return localStorage.getItem(LOCALE_STORAGE_KEY);
    } catch {
        return null;
    }
}

// Sem armazenamento, a escolha ainda vale até a página recarregar.
export function storeLocale(locale: Locale): void {
    try {
        localStorage.setItem(LOCALE_STORAGE_KEY, locale);
    } catch {
        return;
    }
}
