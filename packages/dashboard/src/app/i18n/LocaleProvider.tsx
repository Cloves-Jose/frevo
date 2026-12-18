import { useLayoutEffect, useMemo, useState, type ReactNode } from "react";

import { readPreferredLocale, storeLocale } from "../../features/language-switch";
import { LocaleContext, type Locale, type LocaleChoice } from "../../shared/i18n";

// O idioma do painel inteiro: o guardado ou o do navegador, até a pessoa escolher outro.
export function LocaleProvider({ children }: Readonly<{ children: ReactNode }>) {
    const [locale, setLocale] = useState(readPreferredLocale);
    useDocumentLanguage(locale);
    const choice = useMemo<LocaleChoice>(() => ({ locale, chooseLocale: storeAndApply(setLocale) }), [locale]);
    return <LocaleContext value={choice}>{children}</LocaleContext>;
}

function storeAndApply(apply: (locale: Locale) => void): (locale: Locale) => void {
    return (locale) => {
        storeLocale(locale);
        apply(locale);
    };
}

// O lang da página diz ao leitor de tela com que voz ler, e ao navegador que não precisa oferecer a tradução.
function useDocumentLanguage(locale: Locale): void {
    useLayoutEffect(() => {
        document.documentElement.lang = locale;
    }, [locale]);
}
