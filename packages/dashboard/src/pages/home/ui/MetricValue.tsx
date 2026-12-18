import { Info } from "lucide-react";
import type { ReactNode } from "react";

import { useMessages } from "../../../shared/i18n";
import { Tooltip } from "../../../shared/ui/tooltip";
import { HOME_MESSAGES } from "../i18n";
import type { MetricText } from "../i18n/home-messages";

const EXPLANATION_BUTTON_CLASSES =
    "flex size-6 cursor-help items-center justify-center rounded-sm text-ink-muted hover:bg-surface-raised hover:text-ink";

interface MetricValueProps {
    text: MetricText;
    children: ReactNode;
}

// Uma coluna do resumo: o rótulo com a explicação ao lado (<dt>) e o valor (<dd>), que o leitor de tela associa.
export function MetricValue({ text, children }: Readonly<MetricValueProps>) {
    return (
        <div className="px-4">
            <dt className="flex items-center gap-1 text-label text-ink-muted">
                <span>{text.label}</span>
                <MetricExplanation text={text} />
            </dt>
            <dd>{children}</dd>
        </div>
    );
}

// Um botão, e não só o ícone, para a explicação abrir também pelo teclado; o Radix a liga ao botão para o leitor de tela.
function MetricExplanation({ text }: Readonly<{ text: MetricText }>) {
    const { whatIs } = useMessages(HOME_MESSAGES);
    return (
        <Tooltip label={text.explanation}>
            <button type="button" aria-label={whatIs(text.label)} className={EXPLANATION_BUTTON_CLASSES}>
                <Info aria-hidden="true" className="size-4" />
            </button>
        </Tooltip>
    );
}
