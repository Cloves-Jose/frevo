import { Contrast } from "lucide-react";
import { useState } from "react";

import { LOCALE, useMessages, type Localized } from "../../../shared/i18n";
import { Tooltip } from "../../../shared/ui/tooltip";
import { THEME, applyAndStoreTheme, oppositeOf, readAppliedTheme, type Theme } from "../model/theme";

// Pelo tema atual. O nome diz o que o clique faz: é o que a pessoa e o leitor de tela precisam para decidir.
const ACTION_LABELS: Localized<Record<Theme, string>> = {
    [LOCALE.PT_BR]: { [THEME.DARK]: "Ativar tema claro", [THEME.LIGHT]: "Ativar tema escuro" },
    [LOCALE.EN]: { [THEME.DARK]: "Switch to light theme", [THEME.LIGHT]: "Switch to dark theme" },
    [LOCALE.ES]: { [THEME.DARK]: "Activar el tema claro", [THEME.LIGHT]: "Activar el tema oscuro" },
};

const BUTTON_CLASSES =
    "flex size-10 cursor-pointer items-center justify-center rounded-md text-ink-muted hover:bg-surface-raised hover:text-ink";

// Alterna entre o tema escuro e o claro. Começa pelo que o public/theme-init.js já aplicou antes da primeira pintura.
export function ThemeToggle() {
    const [theme, setTheme] = useState(readAppliedTheme);
    const label = useMessages(ACTION_LABELS)[theme];
    const switchTheme = () => {
        const next = oppositeOf(theme);
        applyAndStoreTheme(next);
        setTheme(next);
    };
    return (
        <Tooltip label={label} side="left">
            <button type="button" onClick={switchTheme} aria-label={label} className={BUTTON_CLASSES}>
                <Contrast aria-hidden="true" />
            </button>
        </Tooltip>
    );
}
