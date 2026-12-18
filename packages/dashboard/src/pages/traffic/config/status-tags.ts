import { COMPLETION, RESPONSE_ORIGIN, type Completion, type ExchangeEvent, type ResponseOrigin } from "@frevo/events";

import { corsBlockOf } from "../../../entities/traffic";
import type { TrafficPageMessages } from "../i18n";

export interface Tag {
    label: string;
    classes: string;
}

type TagMessages = TrafficPageMessages["tags"];
type TagWriter = (messages: TagMessages) => Tag;

// Só o contorno: o selo diz quem gerou a resposta, e a cor fica com o status.
const ORIGIN_TAG_CLASSES = "border border-border-strong text-ink-muted";

// Quem gerou a resposta, só quando não foi o seu código: o padrão (backend ou rotas da aplicação) fica sem selo.
const ORIGIN_TAGS: Readonly<Partial<Record<ResponseOrigin, TagWriter>>> = {
    [RESPONSE_ORIGIN.PROXY]: ({ proxy }) => ({ label: proxy, classes: ORIGIN_TAG_CLASSES }),
    [RESPONSE_ORIGIN.CONNECTION]: ({ connection }) => ({ label: connection, classes: ORIGIN_TAG_CLASSES }),
};

// O corpo que não chegou inteiro, mesmo com um status de sucesso: o status já tinha saído quando a resposta falhou.
const COMPLETION_TAGS: Readonly<Partial<Record<Completion, TagWriter>>> = {
    [COMPLETION.INTERRUPTED]: ({ interrupted }) => ({ label: interrupted, classes: "bg-danger-bg text-danger" }),
    [COMPLETION.ABANDONED]: ({ abandoned }) => ({ label: abandoned, classes: "bg-surface-raised text-ink-muted" }),
};

// A resposta que o navegador não entrega à página, mesmo com um status de sucesso: o detalhe da troca explica.
const CORS_TAG: Tag = { label: "CORS", classes: "bg-warning-bg text-warning" };

// O frevo provocou um problema de propósito nesta troca (--chaos).
const CHAOS_TAG: Tag = { label: "chaos", classes: "bg-warning-bg text-warning" };

// O que o status sozinho não diz: quem gerou a resposta quando foi o frevo, se o corpo deixou de chegar inteiro, se o
// navegador bloqueia a resposta e se o chaos agiu nela.
export function describeTags(exchange: ExchangeEvent, messages: TagMessages): readonly Tag[] {
    const { response, outcome, chaos } = exchange;
    const tags = [
        ORIGIN_TAGS[response.origin]?.(messages),
        outcome && COMPLETION_TAGS[outcome.completion]?.(messages),
        corsBlockOf(exchange) && CORS_TAG,
        chaos && CHAOS_TAG,
    ];
    return tags.filter((tag) => tag !== undefined);
}
