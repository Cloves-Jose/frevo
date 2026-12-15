import type { HeaderList, RecordedRequest } from "@frevo/events";

import { joinClasses } from "../../../shared/lib";
import { Panel } from "../../../shared/ui/panel";
import { changeReasonOf, type ChangeReason } from "../config/header-changes";
import { compareHeaders, HEADER_CHANGE, rewrittenTargetOf, type ComparedHeader, type HeaderChange } from "../lib/header-comparison";
import type { HeaderVisibility } from "../model/use-revealed-headers";
import { CELL_CLASSES, HeaderTable, NameCell, ReceivedCell, VALUE_CELL_CLASSES } from "./HeaderTable";
import { HeaderValue } from "./HeaderValue";

const MASKED_NOTE = "Cabeçalhos sensíveis ficam mascarados";
const RECEIVED_COLUMNS = ["Cabeçalho", "Do cliente para o frevo"];
const COMPARED_COLUMNS = [...RECEIVED_COLUMNS, "Do frevo para o backend", "Por quê"];

interface ChangeLabel {
    label: string;
    classes: string;
}

const CHANGE_LABELS: Readonly<Record<HeaderChange, ChangeLabel>> = {
    [HEADER_CHANGE.SAME]: { label: "Igual", classes: "text-ink-muted" },
    [HEADER_CHANGE.CHANGED]: { label: "Alterado", classes: "font-semibold text-info" },
    [HEADER_CHANGE.ADDED]: { label: "Adicionado", classes: "font-semibold text-success" },
    [HEADER_CHANGE.REMOVED]: { label: "Removido", classes: "font-semibold text-ink" },
};

interface RequestHeadersProps {
    request: RecordedRequest;
    visibility: HeaderVisibility;
}

// No proxy, os cabeçalhos dos dois saltos lado a lado; sem um backend a quem enviar, só os que chegaram.
export function RequestHeaders({ request, visibility }: Readonly<RequestHeadersProps>) {
    const { headers, forwarded } = request;
    if (forwarded === undefined) return <ReceivedHeaders headers={headers} visibility={visibility} />;
    return (
        <Panel title="Cabeçalhos da requisição: o que mudou no caminho" aside={MASKED_NOTE}>
            <RewrittenTarget request={request} />
            <HeaderTable caption="Cada cabeçalho nos dois saltos" columns={COMPARED_COLUMNS}>
                {compareHeaders(headers, forwarded.headers).map((header) => (
                    <ComparedRow key={header.name} header={header} visibility={visibility} />
                ))}
            </HeaderTable>
        </Panel>
    );
}

function ReceivedHeaders({ headers, visibility }: Readonly<{ headers: HeaderList; visibility: HeaderVisibility }>) {
    return (
        <Panel title="Cabeçalhos da requisição" aside={MASKED_NOTE}>
            <HeaderTable caption="Os cabeçalhos que o cliente enviou" columns={RECEIVED_COLUMNS}>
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
    const rewritten = rewrittenTargetOf(request);
    if (rewritten === undefined) return null;
    return (
        <p className="pb-3 text-body-sm text-ink-muted">
            O backend recebeu o caminho sem o prefixo: <code className="text-code break-all text-ink">{rewritten}</code>
        </p>
    );
}

interface ComparedRowProps {
    header: ComparedHeader;
    visibility: HeaderVisibility;
}

function ComparedRow({ header, visibility }: Readonly<ComparedRowProps>) {
    return (
        <tr className="border-t">
            <NameCell name={header.name} />
            <ReceivedCell name={header.name} value={header.received} visibility={visibility} />
            <ForwardedCell header={header} visibility={visibility} />
            <td className={joinClasses(CELL_CLASSES, "text-ink-muted")}>
                <span className={CHANGE_LABELS[header.change].classes}>{CHANGE_LABELS[header.change].label}</span>
                <ReasonNote reason={changeReasonOf(header)} />
            </td>
        </tr>
    );
}

function ForwardedCell({ header, visibility }: Readonly<ComparedRowProps>) {
    const { name, forwarded } = header;
    return (
        <td className={VALUE_CELL_CLASSES}>
            {forwarded === undefined ? (
                <del className="text-ink-muted">removido</del>
            ) : (
                <HeaderValue name={name} value={forwarded} visibility={visibility} />
            )}
        </td>
    );
}

function ReasonNote({ reason }: Readonly<{ reason: ChangeReason | undefined }>) {
    if (reason === undefined) return null;
    if (reason.referenceUrl === undefined) return ` · ${reason.text}`;
    return (
        <>
            {` · ${reason.text} `}
            <a href={reason.referenceUrl} target="_blank" rel="noreferrer" className="text-accent-ink underline">
                por quê
            </a>
        </>
    );
}
