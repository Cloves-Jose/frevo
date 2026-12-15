import type { ExchangeEvent } from "@frevo/events";
import { memo } from "react";

import {
    EXCHANGE_KIND_LABELS,
    ExchangeLink,
    formatExchangeBytes,
    formatExchangeDuration,
    requestTargetOf,
} from "../../../entities/traffic";
import { formatPreciseClockTime, joinClasses, NO_VALUE } from "../../../shared/lib";
import { StatusCell } from "./StatusCell";

// Toda linha tem a mesma altura (h-12): a lista virtualizada calcula quais estão à vista sem medir nenhuma.
export const ROW_HEIGHT_PX = 48;
// A linha do cabeçalho conta no aria-rowcount, e a primeira troca é a linha 2.
const HEADER_ROWS = 1;
const FIRST_ROW_INDEX = 1;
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

// As linhas à vista, cada uma com a posição dela na lista inteira, e a altura das que não foram desenhadas.
export interface VisibleRows {
    rows: readonly { index: number; exchange: ExchangeEvent }[];
    heightAbove: number;
    heightBelow: number;
}

interface ExchangeTableProps {
    total: number;
    rows: VisibleRows;
}

// As trocas na ordem em que chegaram, das mais antigas para as mais novas, que entram embaixo. Só as linhas à vista
// existem; o aria-rowcount e o aria-rowindex dizem ao leitor de tela o tamanho da lista e onde cada linha fica nela.
export function ExchangeTable({ total, rows }: Readonly<ExchangeTableProps>) {
    return (
        <table aria-rowcount={total + HEADER_ROWS} className="w-full border-collapse text-left">
            <caption className="sr-only">Trocas ao vivo, das mais antigas para as mais novas</caption>
            <thead>
                <tr aria-rowindex={FIRST_ROW_INDEX}>
                    {COLUMNS.map(({ label, alignment }) => (
                        <th key={label} scope="col" className={joinClasses(HEADER_CELL_CLASSES, alignment)}>
                            {label}
                        </th>
                    ))}
                </tr>
            </thead>
            <tbody>
                <SpacerRow height={rows.heightAbove} />
                {rows.rows.map(({ index, exchange }) => (
                    <ExchangeRow key={exchange.id} position={index + HEADER_ROWS + FIRST_ROW_INDEX} exchange={exchange} />
                ))}
                <SpacerRow height={rows.heightBelow} />
            </tbody>
        </table>
    );
}

// O lugar das linhas que não foram desenhadas, para a barra de rolagem ter o tamanho da lista inteira. A altura vai
// pelo style do React, que a CSP permite: ele a escreve pela API do DOM, e não como um atributo no HTML.
function SpacerRow({ height }: Readonly<{ height: number }>) {
    if (height <= 0) return null;
    return (
        <tr aria-hidden="true">
            <td colSpan={COLUMNS.length} style={{ height }} className="p-0" />
        </tr>
    );
}

// Memorizada: a troca que não mudou mantém a referência no estado, e a linha dela não redesenha a cada troca nova.
const ExchangeRow = memo(function ExchangeRow({ position, exchange }: Readonly<{ position: number; exchange: ExchangeEvent }>) {
    const target = requestTargetOf(exchange);
    return (
        <tr aria-rowindex={position} className="h-12 border-t hover:bg-surface-raised">
            <td className={TIME_CELL_CLASSES}>{formatPreciseClockTime(exchange.startedAt)}</td>
            <td className={joinClasses(CELL_CLASSES, "text-code text-accent-ink")}>{exchange.request?.method ?? NO_VALUE}</td>
            <td className={TARGET_CELL_CLASSES} title={target}>
                <ExchangeLink exchange={exchange} label={target} />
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
});
