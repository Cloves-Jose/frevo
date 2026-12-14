import { EXCHANGE_KIND, type ExchangeEvent, type ExchangeKind } from "@frevo/events";

import { useTrafficState, type TrafficData } from "../../../entities/traffic";
import { joinClasses } from "../../../shared/lib";
import { formatClockTime } from "../lib/clock-time";
import { STATUS_CLASS, statusClassOf, type StatusClass } from "../lib/http-status";
import { formatBytes, formatDuration } from "../lib/quantities";
import { requestLineOf } from "../lib/request-line";
import { EmptyNote, Panel } from "./Panel";

// A tabela rola por dentro, com o cabeçalho fixo, e o painel não muda de tamanho com o tráfego.
const SCROLL_AREA_CLASSES = "h-80 overflow-y-auto scrollbar-panel";
const HEADER_CELL_CLASSES = "sticky top-0 bg-surface-raised px-4 py-2 text-label text-ink-muted";
const CELL_CLASSES = "px-4 py-3";
const NO_VALUE = "—";
const IN_PROGRESS = "em andamento";
const NO_EXCHANGES_YET = "Nenhuma troca ainda: as requisições aparecem aqui assim que passam pelo frevo.";
const ALIGN_START = "text-left";
// Números alinhados à direita, como o design system pede para tempos e bytes.
const ALIGN_END = "text-right";
const COLUMNS: readonly { label: string; alignment: string }[] = [
    { label: "Hora", alignment: ALIGN_START },
    { label: "Requisição", alignment: ALIGN_START },
    { label: "Status", alignment: ALIGN_START },
    { label: "Tipo", alignment: ALIGN_START },
    { label: "Backend", alignment: ALIGN_START },
    { label: "Duração", alignment: ALIGN_END },
    { label: "Bytes", alignment: ALIGN_END },
];
const NUMBER_CELL_CLASSES = joinClasses(CELL_CLASSES, ALIGN_END, "text-code-sm tabular-nums");

const KIND_LABELS: Record<ExchangeKind, string> = {
    [EXCHANGE_KIND.HTTP]: "HTTP",
    [EXCHANGE_KIND.STREAM]: "Stream",
    [EXCHANGE_KIND.WEBSOCKET]: "WebSocket",
};

// Pelo design system: 2xx em success, 3xx em info, 4xx em warning e 5xx em danger. O número aparece sempre.
const STATUS_TEXT_CLASSES: Record<StatusClass, string> = {
    [STATUS_CLASS.NEUTRAL]: "text-ink",
    [STATUS_CLASS.SUCCESS]: "text-success",
    [STATUS_CLASS.REDIRECTION]: "text-info",
    [STATUS_CLASS.CLIENT_ERROR]: "text-warning",
    [STATUS_CLASS.SERVER_ERROR]: "text-danger",
};

// As trocas guardadas, da mais recente para a mais antiga, cada uma no estado mais novo.
export function RecentExchanges() {
    const { traffic } = useTrafficState();
    return (
        <Panel title="Últimas trocas">
            <RecentExchangesContent traffic={traffic} />
        </Panel>
    );
}

function RecentExchangesContent({ traffic }: Readonly<{ traffic: TrafficData | undefined }>) {
    if (traffic === undefined) return <EmptyNote>Aguardando o frevo.</EmptyNote>;
    if (traffic.exchanges.length === 0) return <EmptyNote>{NO_EXCHANGES_YET}</EmptyNote>;
    // Focável, para quem usa o teclado rolar a tabela pelas setas.
    return (
        <div tabIndex={0} className={SCROLL_AREA_CLASSES}>
            <ExchangeTable exchanges={traffic.exchanges.toReversed()} />
        </div>
    );
}

function ExchangeTable({ exchanges }: Readonly<{ exchanges: readonly ExchangeEvent[] }>) {
    return (
        <table className="w-full border-collapse text-left">
            <caption className="sr-only">Últimas trocas, da mais recente para a mais antiga</caption>
            <thead>
                <tr>
                    {COLUMNS.map(({ label, alignment }) => (
                        <th key={label} scope="col" className={joinClasses(HEADER_CELL_CLASSES, alignment)}>
                            {label}
                        </th>
                    ))}
                </tr>
            </thead>
            <tbody>
                {exchanges.map((exchange) => (
                    <ExchangeRow key={exchange.id} exchange={exchange} />
                ))}
            </tbody>
        </table>
    );
}

function ExchangeRow({ exchange }: Readonly<{ exchange: ExchangeEvent }>) {
    return (
        <tr className="border-t">
            <td className={joinClasses(CELL_CLASSES, "text-code-sm text-ink-muted")}>{formatClockTime(exchange.startedAt)}</td>
            <td className={joinClasses(CELL_CLASSES, "max-w-72 truncate text-code text-ink")}>{requestLineOf(exchange)}</td>
            <td className={joinClasses(CELL_CLASSES, "text-code", statusTextClassesOf(exchange))}>{exchange.response.status}</td>
            <td className={joinClasses(CELL_CLASSES, "text-body-sm text-ink")}>{KIND_LABELS[exchange.kind]}</td>
            <td className={joinClasses(CELL_CLASSES, "text-code-sm text-ink")}>{exchange.backend ?? NO_VALUE}</td>
            <td className={NUMBER_CELL_CLASSES}>{durationTextOf(exchange)}</td>
            <td className={NUMBER_CELL_CLASSES}>{bytesTextOf(exchange)}</td>
        </tr>
    );
}

// Uma troca que falhou fica em danger mesmo com o status de sucesso que já tinha saído (uma falha no meio do corpo).
function statusTextClassesOf(exchange: ExchangeEvent): string {
    if (exchange.error !== undefined) return STATUS_TEXT_CLASSES[STATUS_CLASS.SERVER_ERROR];
    return STATUS_TEXT_CLASSES[statusClassOf(exchange.response.status)];
}

// A duração só existe quando a troca termina: um stream ou um WebSocket aberto ainda está em andamento.
function durationTextOf({ timings }: ExchangeEvent): string {
    if (timings.totalMs === undefined) return IN_PROGRESS;
    return formatDuration(timings.totalMs);
}

// Os bytes do corpo da resposta ou, num túnel, os dos dois sentidos; só no fim da troca.
function bytesTextOf({ outcome }: ExchangeEvent): string {
    if (outcome === undefined) return NO_VALUE;
    if (outcome.tunnel !== undefined) return formatBytes(outcome.tunnel.bytesToBackend + outcome.tunnel.bytesToClient);
    return formatBytes(outcome.bodyBytes);
}
