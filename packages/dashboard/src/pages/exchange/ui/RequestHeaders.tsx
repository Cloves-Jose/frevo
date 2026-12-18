import type { HeaderList, RecordedRequest } from "@frevo/events";

import { useLocale, useMessages } from "../../../shared/i18n";
import { joinClasses } from "../../../shared/lib";
import { Panel } from "../../../shared/ui/panel";
import { changeReasonOf, type ChangeReason } from "../config/header-changes";
import { EXCHANGE_MESSAGES } from "../i18n";
import { compareHeaders, HEADER_CHANGE, rewrittenTargetOf, type ComparedHeader, type HeaderChange } from "../lib/header-comparison";
import type { HeaderVisibility } from "../model/use-revealed-headers";
import { CELL_CLASSES, HeaderTable, NameCell, ReceivedCell, VALUE_CELL_CLASSES } from "./HeaderTable";
import { HeaderValue } from "./HeaderValue";

const CHANGE_CLASSES: Readonly<Record<HeaderChange, string>> = {
    [HEADER_CHANGE.SAME]: "text-ink-muted",
    [HEADER_CHANGE.CHANGED]: "font-semibold text-info",
    [HEADER_CHANGE.ADDED]: "font-semibold text-success",
    [HEADER_CHANGE.REMOVED]: "font-semibold text-ink",
};

interface RequestHeadersProps {
    request: RecordedRequest;
    visibility: HeaderVisibility;
}

// No proxy, os cabeçalhos dos dois saltos lado a lado; sem um backend a quem enviar, só os que chegaram.
export function RequestHeaders({ request, visibility }: Readonly<RequestHeadersProps>) {
    const { headers, forwarded } = request;
    const { comparedTitle, comparedCaption, maskedNote, columns } = useMessages(EXCHANGE_MESSAGES).headers;
    if (forwarded === undefined) return <ReceivedHeaders headers={headers} visibility={visibility} />;
    return (
        <Panel title={comparedTitle} aside={maskedNote}>
            <RewrittenTarget request={request} />
            <HeaderTable caption={comparedCaption} columns={[columns.header, columns.toFrevo, columns.toBackend, columns.why]}>
                {compareHeaders(headers, forwarded.headers).map((header) => (
                    <ComparedRow key={header.name} header={header} visibility={visibility} />
                ))}
            </HeaderTable>
        </Panel>
    );
}

function ReceivedHeaders({ headers, visibility }: Readonly<{ headers: HeaderList; visibility: HeaderVisibility }>) {
    const { title, caption, columns, maskedNote } = useMessages(EXCHANGE_MESSAGES).headers;
    return (
        <Panel title={title} aside={maskedNote}>
            <HeaderTable caption={caption} columns={[columns.header, columns.toFrevo]}>
                {headers.map(([name, value]) => (
                    <tr key={name} className="border-t">
                        <NameCell name={name} />
                        <ReceivedCell name={name} value={value} visibility={visibility} />
                    </tr>
                ))}
            </HeaderTable>
        </Panel>
    );
}

function RewrittenTarget({ request }: Readonly<{ request: RecordedRequest }>) {
    const messages = useMessages(EXCHANGE_MESSAGES).headers;
    const rewritten = rewrittenTargetOf(request);
    if (rewritten === undefined) return null;
    return (
        <p className="pb-3 text-body-sm text-ink-muted">
            {messages.rewritten} <code className="text-code break-all text-ink">{rewritten}</code>
        </p>
    );
}

interface ComparedRowProps {
    header: ComparedHeader;
    visibility: HeaderVisibility;
}

function ComparedRow({ header, visibility }: Readonly<ComparedRowProps>) {
    const { changes } = useMessages(EXCHANGE_MESSAGES).headers;
    return (
        <tr className="border-t">
            <NameCell name={header.name} />
            <ReceivedCell name={header.name} value={header.received} visibility={visibility} />
            <ForwardedCell header={header} visibility={visibility} />
            <td className={joinClasses(CELL_CLASSES, "text-ink-muted")}>
                <span className={CHANGE_CLASSES[header.change]}>{changes[header.change]}</span>
                <ReasonNote reason={changeReasonOf(header, useLocale())} />
            </td>
        </tr>
    );
}

function ForwardedCell({ header, visibility }: Readonly<ComparedRowProps>) {
    const { removed } = useMessages(EXCHANGE_MESSAGES).headers;
    const { name, forwarded } = header;
    return (
        <td className={VALUE_CELL_CLASSES}>
            {forwarded === undefined ? (
                <del className="text-ink-muted">{removed}</del>
            ) : (
                <HeaderValue name={name} value={forwarded} visibility={visibility} />
            )}
        </td>
    );
}

function ReasonNote({ reason }: Readonly<{ reason: ChangeReason | undefined }>) {
    const { readTheRule } = useMessages(EXCHANGE_MESSAGES).headers;
    if (reason === undefined) return null;
    if (reason.referenceUrl === undefined) return ` · ${reason.text}`;
    return (
        <>
            {` · ${reason.text} `}
            <a href={reason.referenceUrl} target="_blank" rel="noreferrer" className="text-accent-ink underline">
                {readTheRule}
            </a>
        </>
    );
}
