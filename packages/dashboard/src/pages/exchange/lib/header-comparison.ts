import type { HeaderList, RecordedRequest } from "@frevo/events";

export const HEADER_CHANGE = {
    SAME: "same",
    CHANGED: "changed",
    ADDED: "added",
    REMOVED: "removed",
} as const;

export type HeaderChange = (typeof HEADER_CHANGE)[keyof typeof HEADER_CHANGE];

// Um cabeçalho da requisição nos dois saltos: como chegou do cliente e como foi ao backend.
export interface ComparedHeader {
    name: string;
    received?: string | undefined;
    forwarded?: string | undefined;
    change: HeaderChange;
}

// Na ordem em que o cliente enviou, e depois os que o frevo acrescentou.
export function compareHeaders(received: HeaderList, forwarded: HeaderList): ComparedHeader[] {
    const before = new Map(received);
    const after = new Map(forwarded);
    const names = new Set([...before.keys(), ...after.keys()]);
    return [...names].map((name) => compareValues(name, before.get(name), after.get(name)));
}

function compareValues(name: string, received: string | undefined, forwarded: string | undefined): ComparedHeader {
    return { name, received, forwarded, change: changeBetween(received, forwarded) };
}

function changeBetween(received: string | undefined, forwarded: string | undefined): HeaderChange {
    if (received === forwarded) return HEADER_CHANGE.SAME;
    if (received === undefined) return HEADER_CHANGE.ADDED;
    return forwarded === undefined ? HEADER_CHANGE.REMOVED : HEADER_CHANGE.CHANGED;
}

// O caminho que o backend recebeu, quando o --strip-prefix ou o rewriteTo da rota o reescreveu.
export function rewrittenTargetOf({ target, forwarded }: RecordedRequest): string | undefined {
    return forwarded?.target === target ? undefined : forwarded?.target;
}
