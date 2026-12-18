import { ChevronDown, Languages } from "lucide-react";
import type { ChangeEvent } from "react";

import { isLocale, LOCALE, LOCALE_NAMES, useLocaleChoice, useMessages, type Localized } from "../../../shared/i18n";
import { joinClasses } from "../../../shared/lib";

const LABELS: Localized<string> = {
    [LOCALE.PT_BR]: "Idioma",
    [LOCALE.EN]: "Language",
    [LOCALE.ES]: "Idioma",
};

// Sem a aparência do sistema, como os selects da barra de filtros: a mesma altura, a mesma borda e a mesma seta.
const SELECT_CLASSES =
    "h-9 w-full cursor-pointer appearance-none rounded-md border border-border-strong bg-surface pr-9 pl-9 text-body-sm text-ink hover:bg-surface-raised";
const ICON_CLASSES = "pointer-events-none absolute top-1/2 size-4 -translate-y-1/2 text-ink-muted";

const LANGUAGE_OPTIONS = Object.values(LOCALE).map((option) => (
    <option key={option} value={option} lang={option}>
        {LOCALE_NAMES[option]}
    </option>
));

// Escolhe o idioma do painel. O campo mostra o idioma atual, e a lista, cada um escrito nele mesmo; o ícone é para quem
// caiu num idioma que não lê. O select é o do navegador: o teclado e o leitor de tela já sabem usá-lo.
export function LanguageSelect() {
    const { locale, chooseLocale } = useLocaleChoice();
    const choose = ({ target }: ChangeEvent<HTMLSelectElement>) => {
        if (isLocale(target.value)) chooseLocale(target.value);
    };
    return (
        <div className="relative w-36">
            <Languages aria-hidden="true" className={joinClasses(ICON_CLASSES, "left-3")} />
            <select aria-label={useMessages(LABELS)} value={locale} onChange={choose} className={SELECT_CLASSES}>
                {LANGUAGE_OPTIONS}
            </select>
            <ChevronDown aria-hidden="true" className={joinClasses(ICON_CLASSES, "right-3")} />
        </div>
    );
}
