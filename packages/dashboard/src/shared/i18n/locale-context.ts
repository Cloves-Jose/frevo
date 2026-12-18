import { LOCALE, type Locale, type Localized } from "@frevo/events";
import { createContext, useContext } from "react";

export interface LocaleChoice {
    locale: Locale;
    chooseLocale(locale: Locale): void;
}

// Sem um provedor (um componente montado sozinho), vale o idioma em que os textos são escritos primeiro, e não há o que
// trocar. No painel, o LocaleProvider está sempre por fora de tudo.
export const LocaleContext = createContext<LocaleChoice>({ locale: LOCALE.PT_BR, chooseLocale: () => undefined });

export function useLocaleChoice(): LocaleChoice {
    return useContext(LocaleContext);
}

export function useLocale(): Locale {
    return useLocaleChoice().locale;
}

// Os textos no idioma escolhido.
export function useMessages<T>(messages: Localized<T>): T {
    return messages[useLocale()];
}
