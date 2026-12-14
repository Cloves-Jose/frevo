import { COMPLETION, RESPONSE_ORIGIN, type Completion, type ResponseOrigin } from "@frevo/events";
import { ArrowRight, Check, Minus, TriangleAlert, X, type LucideIcon } from "lucide-react";

import { STATUS_CLASS, type StatusClass } from "../../../shared/lib";

export interface StatusBadgeStyle {
    icon: LucideIcon;
    classes: string;
}

export interface Tag {
    label: string;
    classes: string;
}

// Pelo design system: a cor do status e um ícone ao lado do código, porque status nunca é só cor. O 3xx não tem um
// fundo próprio no tema, e fica sobre a superfície elevada.
export const STATUS_BADGE_STYLES: Readonly<Record<StatusClass, StatusBadgeStyle>> = {
    [STATUS_CLASS.NEUTRAL]: { icon: Minus, classes: "bg-surface-raised text-ink-muted" },
    [STATUS_CLASS.SUCCESS]: { icon: Check, classes: "bg-success-bg text-success" },
    [STATUS_CLASS.REDIRECTION]: { icon: ArrowRight, classes: "bg-surface-raised text-info" },
    [STATUS_CLASS.CLIENT_ERROR]: { icon: TriangleAlert, classes: "bg-warning-bg text-warning" },
    [STATUS_CLASS.SERVER_ERROR]: { icon: X, classes: "bg-danger-bg text-danger" },
};

// Só o contorno: o selo diz quem gerou a resposta, e a cor fica com o status.
const ORIGIN_TAG_CLASSES = "border border-border-strong text-ink-muted";

// Quem gerou a resposta, só quando não foi o seu código: o padrão (backend ou rotas da aplicação) fica sem selo.
export const ORIGIN_TAGS: Readonly<Partial<Record<ResponseOrigin, Tag>>> = {
    [RESPONSE_ORIGIN.PROXY]: { label: "proxy", classes: ORIGIN_TAG_CLASSES },
    [RESPONSE_ORIGIN.CONNECTION]: { label: "conexão", classes: ORIGIN_TAG_CLASSES },
};

// O corpo que não chegou inteiro, mesmo com um status de sucesso: o status já tinha saído quando a resposta falhou.
export const COMPLETION_TAGS: Readonly<Partial<Record<Completion, Tag>>> = {
    [COMPLETION.INTERRUPTED]: { label: "interrompida", classes: "bg-danger-bg text-danger" },
    [COMPLETION.ABANDONED]: { label: "abandonada pelo cliente", classes: "bg-surface-raised text-ink-muted" },
};
