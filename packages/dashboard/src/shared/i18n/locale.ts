import { LOCALE, type Localized } from "@frevo/events";

// Cada idioma escrito nele mesmo: quem caiu num que não lê precisa reconhecer o seu.
export const LOCALE_NAMES: Localized<string> = {
    [LOCALE.PT_BR]: "Português",
    [LOCALE.EN]: "English",
    [LOCALE.ES]: "Español",
};
