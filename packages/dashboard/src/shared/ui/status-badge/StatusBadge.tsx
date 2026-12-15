import { ArrowRight, Check, Minus, TriangleAlert, X, type LucideIcon } from "lucide-react";

import { joinClasses, STATUS_CLASS, statusClassOf, type StatusClass } from "../../lib";

interface StatusBadgeStyle {
    icon: LucideIcon;
    classes: string;
}

// Pelo design system: a cor do status e um ícone ao lado do código, porque status nunca é só cor. O 3xx não tem um
// fundo próprio no tema, e fica sobre a superfície elevada.
const STATUS_BADGE_STYLES: Readonly<Record<StatusClass, StatusBadgeStyle>> = {
    [STATUS_CLASS.NEUTRAL]: { icon: Minus, classes: "bg-surface-raised text-ink-muted" },
    [STATUS_CLASS.SUCCESS]: { icon: Check, classes: "bg-success-bg text-success" },
    [STATUS_CLASS.REDIRECTION]: { icon: ArrowRight, classes: "bg-surface-raised text-info" },
    [STATUS_CLASS.CLIENT_ERROR]: { icon: TriangleAlert, classes: "bg-warning-bg text-warning" },
    [STATUS_CLASS.SERVER_ERROR]: { icon: X, classes: "bg-danger-bg text-danger" },
};

interface StatusBadgeProps {
    status: number;
    // O que acompanha o código no mesmo selo: "502 · gerado pelo proxy".
    note?: string | undefined;
    // A cor e o ícone, quando o código sozinho enganaria: um 200 que parou no meio do corpo é uma falha.
    appearance?: StatusClass;
}

export function StatusBadge({ status, note, appearance = statusClassOf(status) }: Readonly<StatusBadgeProps>) {
    const { icon: Icon, classes } = STATUS_BADGE_STYLES[appearance];
    return (
        <span className={joinClasses("inline-flex items-center gap-1 rounded-sm px-2 py-0.5 text-code-sm whitespace-nowrap", classes)}>
            <Icon aria-hidden="true" className="size-3.5" />
            {note === undefined ? status : `${status} · ${note}`}
        </span>
    );
}
