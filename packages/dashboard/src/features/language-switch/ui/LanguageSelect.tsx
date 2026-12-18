import { Languages } from "lucide-react";
import type { ChangeEvent } from "react";

import { isLocale, LOCALE, LOCALE_NAMES, useLocaleChoice, useMessages, type Localized } from "../../../shared/i18n";
import { Tooltip } from "../../../shared/ui/tooltip";

const LABELS: Localized<string> = {
    [LOCALE.PT_BR]: "Idioma",
    [LOCALE.EN]: "Language",
    [LOCALE.ES]: "Idioma",
};

const FRAME_CLASSES =
    "relative flex size-10 items-center justify-center rounded-md text-ink-muted hover:bg-surface-raised hover:text-ink has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-focus";
// Transparente por cima do ícone: o clique, o teclado e a lista são os do select do navegador.
const SELECT_CLASSES = "absolute inset-0 size-full cursor-pointer appearance-none bg-surface text-body-sm text-ink opacity-0";

const LANGUAGE_OPTIONS = Object.values(LOCALE).map((option) => (
    <option key={option} value={option} lang={option}>
        {LOCALE_NAMES[option]}
    </option>
));

// Escolhe o idioma do painel. Um ícone do tamanho da troca de tema, com os idiomas escritos neles mesmos na lista.
export function LanguageSelect() {
    const { locale, chooseLocale } = useLocaleChoice();
    const label = useMessages(LABELS);
    const choose = ({ target }: ChangeEvent<HTMLSelectElement>) => {
        if (isLocale(target.value)) chooseLocale(target.value);
    };
    return (
        <div className={FRAME_CLASSES}>
            <Languages aria-hidden="true" />
            <Tooltip label={label} side="left">
                <select aria-label={label} value={locale} onChange={choose} className={SELECT_CLASSES}>
                    {LANGUAGE_OPTIONS}
                </select>
            </Tooltip>
        </div>
    );
}
