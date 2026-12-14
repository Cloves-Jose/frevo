import { Info } from "lucide-react";
import type { ReactNode } from "react";

import { Tooltip } from "../../../shared/ui/tooltip";

const EXPLANATION_BUTTON_CLASSES =
    "flex size-6 cursor-help items-center justify-center rounded-sm text-ink-muted hover:bg-surface-raised hover:text-ink";

interface MetricValueProps {
    label: string;
    explanation: string;
    children: ReactNode;
}

// Uma coluna do resumo: o rótulo com a explicação ao lado (<dt>) e o valor (<dd>), que o leitor de tela associa.
export function MetricValue({ label, explanation, children }: Readonly<MetricValueProps>) {
    return (
        <div className="px-4">
            <dt className="flex items-center gap-1 text-label text-ink-muted">
                <span>{label}</span>
                <MetricExplanation label={label} explanation={explanation} />
            </dt>
            <dd>{children}</dd>
        </div>
    );
}

interface MetricExplanationProps {
    label: string;
    explanation: string;
}

// Um botão, e não só o ícone, para a explicação abrir também pelo teclado; o Radix a liga ao botão para o leitor de tela.
function MetricExplanation({ label, explanation }: Readonly<MetricExplanationProps>) {
    return (
        <Tooltip label={explanation}>
            <button type="button" aria-label={`O que é ${label}`} className={EXPLANATION_BUTTON_CLASSES}>
                <Info aria-hidden="true" className="size-4" />
            </button>
        </Tooltip>
    );
}
