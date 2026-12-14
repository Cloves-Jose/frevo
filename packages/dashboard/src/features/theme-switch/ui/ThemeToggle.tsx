import { Contrast } from "lucide-react";
import { useState } from "react";

import { Tooltip } from "../../../shared/ui/tooltip";
import { THEME, applyAndStoreTheme, oppositeOf, readAppliedTheme, type Theme } from "../model/theme";

// O nome diz o que o clique faz, e não o tema atual: é o que a pessoa e o leitor de tela precisam para decidir.
const ACTION_LABEL: Record<Theme, string> = {
    [THEME.DARK]: "Ativar tema claro",
    [THEME.LIGHT]: "Ativar tema escuro",
};

const BUTTON_CLASSES =
    "flex size-10 cursor-pointer items-center justify-center rounded-md text-ink-muted hover:bg-surface-raised hover:text-ink";

// Alterna entre o tema escuro e o claro. Começa pelo que o public/theme-init.js já aplicou antes da primeira pintura.
export function ThemeToggle() {
    const [theme, setTheme] = useState(readAppliedTheme);
    const switchTheme = () => {
        const next = oppositeOf(theme);
        applyAndStoreTheme(next);
        setTheme(next);
    };
    return (
        <Tooltip label={ACTION_LABEL[theme]} side="left">
            <button type="button" onClick={switchTheme} aria-label={ACTION_LABEL[theme]} className={BUTTON_CLASSES}>
                <Contrast aria-hidden="true" />
            </button>
        </Tooltip>
    );
}
