import { COMPLETION, RESPONSE_ORIGIN, type Completion, type ResponseOrigin } from "@frevo/events";

export interface Tag {
    label: string;
    classes: string;
}

// Só o contorno: o selo diz quem gerou a resposta, e a cor fica com o status.
const ORIGIN_TAG_CLASSES = "border border-border-strong text-ink-muted";

// Quem gerou a resposta, só quando não foi o seu código: o padrão (backend ou rotas da aplicação) fica sem selo.
export const ORIGIN_TAGS: Readonly<Partial<Record<ResponseOrigin, Tag>>> = {
    [RESPONSE_ORIGIN.PROXY]: { label: "proxy", classes: ORIGIN_TAG_CLASSES },
    [RESPONSE_ORIGIN.CONNECTION]: { label: "conexão", classes: ORIGIN_TAG_CLASSES },
};

// A resposta que o navegador não entrega à página, mesmo com um status de sucesso: o detalhe da troca explica.
export const CORS_TAG: Tag = { label: "CORS", classes: "bg-warning-bg text-warning" };

// O frevo provocou um problema de propósito nesta troca (--chaos).
export const CHAOS_TAG: Tag = { label: "chaos", classes: "bg-warning-bg text-warning" };

// O corpo que não chegou inteiro, mesmo com um status de sucesso: o status já tinha saído quando a resposta falhou.
export const COMPLETION_TAGS: Readonly<Partial<Record<Completion, Tag>>> = {
    [COMPLETION.INTERRUPTED]: { label: "interrompida", classes: "bg-danger-bg text-danger" },
    [COMPLETION.ABANDONED]: { label: "abandonada pelo cliente", classes: "bg-surface-raised text-ink-muted" },
};
