import { LOCALE, type Locale, type Localized } from "../i18n";

const MDN_URL = "https://developer.mozilla.org";
const ENGLISH_EDITION = "en-US";
const MDN_EDITIONS: Localized<string> = {
    [LOCALE.PT_BR]: "pt-BR",
    [LOCALE.EN]: ENGLISH_EDITION,
    [LOCALE.ES]: "es",
};
// Páginas que a edição em espanhol ainda não tem: o link vai para a inglesa, e não para um 404.
const UNTRANSLATED_IN_SPANISH: ReadonlySet<number> = new Set([429, 431, 501]);

// A página do MDN sobre um status, no idioma do painel.
export function mdnStatusUrl(status: number, locale: Locale): string {
    return `${MDN_URL}/${statusEditionFor(status, locale)}/docs/Web/HTTP/Reference/Status/${status}`;
}

function statusEditionFor(status: number, locale: Locale): string {
    const untranslated = locale === LOCALE.ES && UNTRANSLATED_IN_SPANISH.has(status);
    return untranslated ? ENGLISH_EDITION : MDN_EDITIONS[locale];
}

export function mdnCorsUrl(locale: Locale): string {
    return `${MDN_URL}/${MDN_EDITIONS[locale]}/docs/Web/HTTP/Guides/CORS`;
}
