import type { ExchangeEvent } from "@frevo/events";

import { corsBlockOf } from "../../../entities/traffic";
import { joinClasses } from "../../../shared/lib";
import { StatusBadge } from "../../../shared/ui/status-badge";
import { CHAOS_TAG, COMPLETION_TAGS, CORS_TAG, ORIGIN_TAGS, type Tag } from "../config/status-tags";

const TAG_CLASSES = "inline-flex items-center gap-1 rounded-sm px-2 py-0.5 text-code-sm whitespace-nowrap";

// O status com o ícone da classe, quem gerou a resposta quando foi o frevo, se o corpo deixou de chegar inteiro,
// se o navegador bloqueia a resposta e se o chaos agiu nela.
export function StatusCell({ exchange }: Readonly<{ exchange: ExchangeEvent }>) {
    const { response, outcome } = exchange;
    return (
        <div className="flex items-center gap-2">
            <StatusBadge status={response.status} />
            <OptionalTag tag={ORIGIN_TAGS[response.origin]} />
            <OptionalTag tag={outcome === undefined ? undefined : COMPLETION_TAGS[outcome.completion]} />
            <OptionalTag tag={corsBlockOf(exchange) && CORS_TAG} />
            <OptionalTag tag={exchange.chaos && CHAOS_TAG} />
        </div>
    );
}

function OptionalTag({ tag }: Readonly<{ tag: Tag | undefined }>) {
    if (tag === undefined) return null;
    return <span className={joinClasses(TAG_CLASSES, tag.classes)}>{tag.label}</span>;
}
