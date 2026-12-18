import { createPerLocale, LOCALE, type Localized } from "@frevo/events";

// Uma mensagem em todos os idiomas. Quem a cria não sabe qual a pessoa lê: a escolha fica para a saída (o log, o
// terminal, o corpo de uma resposta), e por isso um erro pode ser montado antes de o idioma ser conhecido.
export type LocalizedText = Localized<string>;

// A mesma mudança em todos os idiomas.
export function mapText(text: LocalizedText, change: (text: string) => string): LocalizedText {
    return createPerLocale((locale) => change(text[locale]));
}

// "timeout: Duração inválida...", com um nome que não se traduz na frente.
export function labelText(label: string, text: LocalizedText): LocalizedText {
    return mapText(text, (translation) => `${label}: ${translation}`);
}

// Um erro lançado que pode acabar no log. A mensagem do Error, para quem o vê fora do frevo, fica em inglês.
export class LocalizedError extends Error {
    constructor(readonly text: LocalizedText) {
        super(text[LOCALE.EN]);
    }
}
