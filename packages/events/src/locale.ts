// Os idiomas do frevo, pelos códigos que o navegador (BCP 47) e o Intl usam. O painel e o proxy falam os mesmos:
// acrescentar um idioma aqui faz os dois deixarem de compilar até terem todos os textos nele.
export const LOCALE = {
    PT_BR: "pt-BR",
    EN: "en",
    ES: "es",
} as const;

export type Locale = (typeof LOCALE)[keyof typeof LOCALE];

// Uma versão para cada idioma: a que faltar não compila.
export type Localized<T> = Readonly<Record<Locale, T>>;

export const FALLBACK_LOCALE: Locale = LOCALE.EN;
const REGION_SEPARATOR = "-";

// Pelo idioma, sem a região: o português de Portugal e o espanhol do México são atendidos pelas versões que existem.
const LOCALES_BY_LANGUAGE: ReadonlyMap<string, Locale> = new Map([
    ["pt", LOCALE.PT_BR],
    ["en", LOCALE.EN],
    ["es", LOCALE.ES],
]);

// O primeiro idioma da lista de preferências da pessoa que o frevo fala, ou o inglês.
export function chooseLocale(preferredLanguages: readonly string[]): Locale {
    return preferredLanguages.map(findLocale).find((locale) => locale !== undefined) ?? FALLBACK_LOCALE;
}

// O idioma de uma etiqueta como "pt", "pt-PT" ou "ES-mx"; ausente quando o frevo não o fala.
export function findLocale(languageTag: string): Locale | undefined {
    const [language = ""] = languageTag.toLowerCase().split(REGION_SEPARATOR);
    return LOCALES_BY_LANGUAGE.get(language);
}

export function isLocale(value: unknown): value is Locale {
    return Object.values<unknown>(LOCALE).includes(value);
}

// Um valor por idioma, a partir da mesma receita.
export function createPerLocale<T>(create: (locale: Locale) => T): Localized<T> {
    return {
        [LOCALE.PT_BR]: create(LOCALE.PT_BR),
        [LOCALE.EN]: create(LOCALE.EN),
        [LOCALE.ES]: create(LOCALE.ES),
    };
}
