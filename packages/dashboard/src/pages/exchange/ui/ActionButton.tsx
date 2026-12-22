import type { LucideIcon } from "lucide-react";
import { useId } from "react";

interface ActionButtonProps {
    icon: LucideIcon;
    label: string;
    // O que aconteceu com a ação, ou por que ela não está disponível: anunciado quando muda, e lido junto com o botão.
    note: string;
    onClick: () => void;
    disabled?: boolean;
}

const BUTTON_CLASSES =
    "inline-flex cursor-pointer items-center gap-2 rounded-md border border-border-strong bg-surface px-3 py-2 text-body-sm font-medium text-ink hover:bg-surface-raised disabled:cursor-not-allowed disabled:opacity-50";

// Uma ação no topo de uma tela, com o aviso embaixo dela.
export function ActionButton({ icon: Icon, label, note, onClick, disabled = false }: Readonly<ActionButtonProps>) {
    const noteId = useId();
    return (
        <div className="flex max-w-72 shrink-0 flex-col items-end gap-1">
            <button type="button" onClick={onClick} disabled={disabled} aria-describedby={noteId} className={BUTTON_CLASSES}>
                <Icon aria-hidden="true" className="size-4" />
                {label}
            </button>
            <p id={noteId} role="status" className="text-right text-body-sm text-ink-muted">
                {note}
            </p>
        </div>
    );
}
