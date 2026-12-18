import { EXCHANGE_KIND, FRAMING, type BackendResponseHead, type ExchangeEvent } from "@frevo/events";

import { useLocale, useMessages } from "../../../shared/i18n";
import { formatBytes } from "../../../shared/lib";
import { Panel } from "../../../shared/ui/panel";
import { EXCHANGE_MESSAGES } from "../i18n";
import type { HeaderVisibility } from "../model/use-revealed-headers";
import { HeaderValue, RevealButton } from "./HeaderValue";

interface ResponseProps {
    exchange: ExchangeEvent;
    visibility: HeaderVisibility;
}

// A cabeça como o backend a enviou, para comparar com a que o cliente recebeu.
export function BackendResponse({ exchange, visibility }: Readonly<ResponseProps>) {
    const { backendTitle } = useMessages(EXCHANGE_MESSAGES).responses;
    const { fromBackend } = exchange.response;
    return (
        <Panel title={backendTitle}>
            {fromBackend === undefined ? <NoBackendResponse /> : <ResponseHead head={fromBackend} visibility={visibility} />}
        </Panel>
    );
}

// "Válida" porque o backend pode ter respondido algo que não é HTTP: também aí não há uma cabeça para mostrar.
function NoBackendResponse() {
    const { noneTitle, noneNote } = useMessages(EXCHANGE_MESSAGES).responses;
    return (
        <div className="rounded-lg border border-dashed border-border-strong p-4 text-body-sm">
            <p className="font-semibold text-ink">{noneTitle}</p>
            <p className="text-ink-muted">{noneNote}</p>
        </div>
    );
}

export function ClientResponse({ exchange, visibility }: Readonly<ResponseProps>) {
    const { clientTitle } = useMessages(EXCHANGE_MESSAGES).responses;
    return (
        <Panel title={clientTitle}>
            <ResponseHead head={exchange.response} visibility={visibility} />
            <p className="pt-3 text-body-sm text-ink-muted"><BodyNote exchange={exchange} /></p>
        </Panel>
    );
}

function BodyNote({ exchange }: Readonly<{ exchange: ExchangeEvent }>) {
    const locale = useLocale();
    const messages = useMessages(EXCHANGE_MESSAGES).responses;
    const { kind, outcome, response } = exchange;
    if (kind === EXCHANGE_KIND.WEBSOCKET) return messages.tunnelBody;
    if (response.framing === FRAMING.NONE) return messages.noBody;
    if (outcome === undefined) return `${messages.sendingBody} ${messages.bodiesNotShown}`;
    return `${messages.body(formatBytes(outcome.bodyBytes, locale))} ${messages.bodiesNotShown}`;
}

// Sem a versão do HTTP na linha de status: o evento não grava a do backend.
function ResponseHead({ head, visibility }: Readonly<{ head: BackendResponseHead; visibility: HeaderVisibility }>) {
    return (
        <div className="rounded-lg bg-surface-raised p-4 text-code text-ink">
            <p className="font-medium">
                {head.status} {head.reason}
            </p>
            <ul>
                {head.headers.map(([name, value], index) => (
                    // O mesmo nome pode se repetir (Set-Cookie), e a lista não muda de ordem: a posição é a identidade.
                    <li key={index}>
                        <span className="text-ink-muted">{name}:</span> <HeaderValue name={name} value={value} visibility={visibility} />
                        <RevealButton name={name} visibility={visibility} />
                    </li>
                ))}
            </ul>
        </div>
    );
}
