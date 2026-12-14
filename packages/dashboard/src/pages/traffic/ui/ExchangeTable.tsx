import type { ExchangeEvent } from "@frevo/events";

import {
    EXCHANGE_KIND_LABELS,
    formatExchangeBytes,
    formatExchangeDuration,
    requestTargetOf,
} from "../../../entities/traffic";
import { formatPreciseClockTime, joinClasses, NO_VALUE } from "../../../shared/lib";
import { StatusCell } from "./StatusCell";

const HEADER_CELL_CLASSES = "sticky top-0 z-10 bg-surface-raised px-4 py-2 text-label text-ink-muted";
const CELL_CLASSES = "px-4 py-3";
const ALIGN_START = "text-left";
// Números alinhados à direita, como o design system pede para tempos e bytes.
const ALIGN_END = "text-right";
const COLUMNS: readonly { label: string; alignment: string }[] = [
    { label: "Hora", alignment: ALIGN_START },
    { label: "Método", alignment: ALIGN_START },
    { label: "Caminho", alignment: ALIGN_START },
    { label: "Status", alignment: ALIGN_START },
    { label: "Backend", alignment: ALIGN_START },
    { label: "Duração", alignment: ALIGN_END },
    { label: "Tamanho", alignment: ALIGN_END },
    { label: "Tipo", alignment: ALIGN_START },
];
const NUMBER_CELL_CLASSES = joinClasses(CELL_CLASSES, ALIGN_END, "text-code-sm whitespace-nowrap tabular-nums text-ink");
const TIME_CELL_CLASSES = joinClasses(CELL_CLASSES, "text-code-sm whitespace-nowrap tabular-nums text-ink-muted");
const TARGET_CELL_CLASSES = joinClasses(CELL_CLASSES, "max-w-96 truncate text-code text-ink");

// As trocas na ordem em que chegaram, das mais antigas para as mais novas, que entram embaixo.
export function ExchangeTable({ exchanges }: Readonly<{ exchanges: readonly ExchangeEvent[] }>) {
    return (
        <table className="w-full border-collapse text-left">
            <caption className="sr-only">Trocas ao vivo, das mais antigas para as mais novas</caption>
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
    const target = requestTargetOf(exchange);
    return (
        <tr className="border-t hover:bg-surface-raised">
            <td className={TIME_CELL_CLASSES}>{formatPreciseClockTime(exchange.startedAt)}</td>
            <td className={joinClasses(CELL_CLASSES, "text-code text-accent-ink")}>{exchange.request?.method ?? NO_VALUE}</td>
            <td className={TARGET_CELL_CLASSES} title={target}>
                {target}
            </td>
            <td className={CELL_CLASSES}>
                <StatusCell exchange={exchange} />
            </td>
            <td className={joinClasses(CELL_CLASSES, "text-code-sm text-ink")}>{exchange.backend ?? NO_VALUE}</td>
            <td className={NUMBER_CELL_CLASSES}>{formatExchangeDuration(exchange)}</td>
            <td className={NUMBER_CELL_CLASSES}>{formatExchangeBytes(exchange)}</td>
            <td className={joinClasses(CELL_CLASSES, "text-body-sm text-ink")}>{EXCHANGE_KIND_LABELS[exchange.kind]}</td>
        </tr>
    );
}
