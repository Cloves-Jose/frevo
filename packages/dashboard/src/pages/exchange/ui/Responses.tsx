import { EXCHANGE_KIND, FRAMING, type BackendResponseHead, type ExchangeEvent } from "@frevo/events";

import { formatBytes } from "../../../shared/lib";
import { Panel } from "../../../shared/ui/panel";
import type { HeaderVisibility } from "../model/use-revealed-headers";
import { HeaderValue, RevealButton } from "./HeaderValue";

const BODIES_NOT_SHOWN = "Os corpos não são exibidos nesta versão do painel.";

interface ResponseProps {
    exchange: ExchangeEvent;
    visibility: HeaderVisibility;
}

// A cabeça como o backend a enviou, para comparar com a que o cliente recebeu.
export function BackendResponse({ exchange, visibility }: Readonly<ResponseProps>) {
    const { fromBackend } = exchange.response;
    return (
        <Panel title="Resposta do backend">
            {fromBackend === undefined ? <NoBackendResponse /> : <ResponseHead head={fromBackend} visibility={visibility} />}
        </Panel>
    );
}

// "Válida" porque o backend pode ter respondido algo que não é HTTP: também aí não há uma cabeça para mostrar.
function NoBackendResponse() {
    return (
        <div className="rounded-lg border border-dashed border-border-strong p-4 text-body-sm">
            <p className="font-semibold text-ink">Nenhuma resposta válida recebida</p>
            <p className="text-ink-muted">
                Se o backend tivesse respondido, a linha de status e os cabeçalhos dele apareceriam aqui.
            </p>
        </div>
    );
}

export function ClientResponse({ exchange, visibility }: Readonly<ResponseProps>) {
    return (
        <Panel title="Resposta enviada ao cliente">
            <ResponseHead head={exchange.response} visibility={visibility} />
            <p className="pt-3 text-body-sm text-ink-muted">{describeBody(exchange)}</p>
        </Panel>
    );
}

function describeBody({ kind, outcome, response }: ExchangeEvent): string {
    if (kind === EXCHANGE_KIND.WEBSOCKET) return "Depois do 101, a conexão virou um túnel: as mensagens não são exibidas.";
    if (response.framing === FRAMING.NONE) return "Esta resposta não tem corpo.";
    if (outcome === undefined) return `O corpo ainda está sendo enviado. ${BODIES_NOT_SHOWN}`;
    return `Corpo de ${formatBytes(outcome.bodyBytes)}. ${BODIES_NOT_SHOWN}`;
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
