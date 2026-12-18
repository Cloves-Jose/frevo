// Os idiomas do painel, pelos códigos que o navegador (BCP 47) e o Intl usam.
export const LOCALE = {
    PT_BR: "pt-BR",
    EN: "en",
    ES: "es",
} as const;

export type Locale = (typeof LOCALE)[keyof typeof LOCALE];

// Uma versão para cada idioma: a que faltar não compila.
export type Localized<T> = Readonly<Record<Locale, T>>;

// Cada idioma escrito nele mesmo: quem caiu num que não lê precisa reconhecer o seu.
export const LOCALE_NAMES: Localized<string> = {
    [LOCALE.PT_BR]: "Português",
    [LOCALE.EN]: "English",
    [LOCALE.ES]: "Español",
};

const FALLBACK_LOCALE = LOCALE.EN;
const REGION_SEPARATOR = "-";

// Pelo idioma, sem a região: o português de Portugal e o espanhol do México são atendidos pelas versões que existem.
const LOCALES_BY_LANGUAGE: ReadonlyMap<string, Locale> = new Map([
    ["pt", LOCALE.PT_BR],
    ["en", LOCALE.EN],
    ["es", LOCALE.ES],
]);

// O primeiro idioma da lista de preferências da pessoa que o painel fala, ou o inglês.
export function chooseLocale(preferredLanguages: readonly string[]): Locale {
    return preferredLanguages.map(localeForLanguage).find((locale) => locale !== undefined) ?? FALLBACK_LOCALE;
}

function localeForLanguage(languageTag: string): Locale | undefined {
    const [language = ""] = languageTag.toLowerCase().split(REGION_SEPARATOR);
    return LOCALES_BY_LANGUAGE.get(language);
}

export function isLocale(value: unknown): value is Locale {
    return Object.values<unknown>(LOCALE).includes(value);
}

// Um objeto por idioma, criado uma vez só: os formatos do Intl são caros de montar a cada número.
export function createPerLocale<T>(create: (locale: Locale) => T): Localized<T> {
    return {
        [LOCALE.PT_BR]: create(LOCALE.PT_BR),
        [LOCALE.EN]: create(LOCALE.EN),
        [LOCALE.ES]: create(LOCALE.ES),
    };
}
