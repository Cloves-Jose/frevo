import type { ExchangeEvent } from "@frevo/events";

import { joinClasses, statusClassOf } from "../../../shared/lib";
import { COMPLETION_TAGS, ORIGIN_TAGS, STATUS_BADGE_STYLES, type Tag } from "../config/status-tags";

const TAG_CLASSES = "inline-flex items-center gap-1 rounded-sm px-2 py-0.5 text-code-sm whitespace-nowrap";

// O status com o ícone da classe, quem gerou a resposta quando foi o frevo, e se o corpo deixou de chegar inteiro.
export function StatusCell({ exchange }: Readonly<{ exchange: ExchangeEvent }>) {
    const { response, outcome } = exchange;
    return (
        <div className="flex items-center gap-2">
            <StatusBadge status={response.status} />
            <OptionalTag tag={ORIGIN_TAGS[response.origin]} />
            <OptionalTag tag={outcome === undefined ? undefined : COMPLETION_TAGS[outcome.completion]} />
        </div>
    );
}

function StatusBadge({ status }: Readonly<{ status: number }>) {
    const { icon: Icon, classes } = STATUS_BADGE_STYLES[statusClassOf(status)];
    return (
        <span className={joinClasses(TAG_CLASSES, classes)}>
            <Icon aria-hidden="true" className="size-3.5" />
            {status}
        </span>
    );
}

function OptionalTag({ tag }: Readonly<{ tag: Tag | undefined }>) {
    if (tag === undefined) return null;
    return <span className={joinClasses(TAG_CLASSES, tag.classes)}>{tag.label}</span>;
}
