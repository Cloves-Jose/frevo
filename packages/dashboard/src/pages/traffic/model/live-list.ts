import type { ExchangeEvent } from "@frevo/events";

export const NO_EXCHANGES: readonly ExchangeEvent[] = [];
export const NOTHING_HIDDEN: ReadonlySet<string> = new Set();

// As trocas que a lista mostra: as da fonte (a pausada ou a ao vivo), sem as que a pessoa limpou.
export function withoutHidden(exchanges: readonly ExchangeEvent[], hiddenIds: ReadonlySet<string>): readonly ExchangeEvent[] {
    if (hiddenIds.size === 0) return exchanges;
    return exchanges.filter(({ id }) => !hiddenIds.has(id));
}

// As trocas chegam do servidor na ordem de chegada; a lista as mostra ao contrário, como a visão geral.
export function newestFirst(exchanges: readonly ExchangeEvent[]): readonly ExchangeEvent[] {
    return exchanges.toReversed();
}

// Quantas trocas da lista ao vivo não estão em nenhum dos grupos já vistos (a lista pausada, as que foram limpas).
export function countUnseen(live: readonly ExchangeEvent[], ...seenGroups: readonly ReadonlySet<string>[]): number {
    return live.filter(({ id }) => !seenGroups.some((seenIds) => seenIds.has(id))).length;
}

// Os ids de todas as trocas dadas, para esconder o que está na tela ou saber o que já foi visto.
export function idsOf(...lists: readonly (readonly ExchangeEvent[])[]): ReadonlySet<string> {
    return new Set(lists.flatMap((exchanges) => exchanges.map(({ id }) => id)));
}
