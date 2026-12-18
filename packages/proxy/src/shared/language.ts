import { chooseLocale, findLocale, type Locale } from "@frevo/events";
import type { LocalizedText } from "./localized-text.js";
import { SHARED_MESSAGES } from "./messages.js";
import { fail, succeed, type Result } from "./result.js";

// "es", "es-MX" e "ES" pedem o mesmo idioma: só a língua conta, e não a região.
export function parseLanguage(text: string): Result<Locale, LocalizedText> {
    const locale = findLocale(text);
    return locale === undefined ? fail(SHARED_MESSAGES.unknownLanguage(text)) : succeed(locale);
}

// O idioma do sistema: o Intl o lê do Windows e do macOS, e do LANG no Linux. Num contêiner sem LANG, ele dá o inglês.
export function detectSystemLocale(): Locale {
    return chooseLocale([new Intl.DateTimeFormat().resolvedOptions().locale]);
}
