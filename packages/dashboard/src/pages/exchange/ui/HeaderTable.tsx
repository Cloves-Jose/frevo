import type { ReactNode } from "react";

import { joinClasses, NO_VALUE } from "../../../shared/lib";
import type { HeaderVisibility } from "../model/use-revealed-headers";
import { HeaderValue, RevealButton } from "./HeaderValue";

const COLUMN_CLASSES = "px-3 py-2 text-left text-label text-ink-muted";
export const CELL_CLASSES = "px-3 py-2 align-top";
export const VALUE_CELL_CLASSES = joinClasses(CELL_CLASSES, "text-code text-ink");

interface HeaderTableProps {
    caption: string;
    columns: readonly string[];
    children: ReactNode;
}

// A moldura das tabelas de cabeçalhos; quem a usa escolhe as colunas e monta as linhas.
export function HeaderTable({ caption, columns, children }: Readonly<HeaderTableProps>) {
    return (
        <table className="w-full border-collapse text-body-sm">
            <caption className="sr-only">{caption}</caption>
            <thead>
                <tr>
                    {columns.map((column) => (
                        <th key={column} scope="col" className={COLUMN_CLASSES}>
                            {column}
                        </th>
                    ))}
                </tr>
            </thead>
            <tbody>{children}</tbody>
        </table>
    );
}

export function NameCell({ name }: Readonly<{ name: string }>) {
    return (
        <th scope="row" className={joinClasses(VALUE_CELL_CLASSES, "text-left font-medium")}>
            {name}
        </th>
    );
}

interface ReceivedCellProps {
    name: string;
    // Ausente quando o cliente não enviou o cabeçalho.
    value: string | undefined;
    visibility: HeaderVisibility;
}

// O valor como chegou do cliente, com o botão que o revela se ele for sensível.
export function ReceivedCell({ name, value, visibility }: Readonly<ReceivedCellProps>) {
    if (value === undefined) return <td className={joinClasses(CELL_CLASSES, "text-ink-muted")}>{NO_VALUE}</td>;
    return (
        <td className={VALUE_CELL_CLASSES}>
            <HeaderValue name={name} value={value} visibility={visibility} />
            <RevealButton name={name} visibility={visibility} />
        </td>
    );
}
