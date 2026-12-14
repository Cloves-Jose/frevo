import { RETAINED_EXCHANGES, type BackendStatus, type ExchangeEvent } from "@frevo/events";

import type { StreamMessage } from "../../../shared/api";
import type { TrafficData } from "./traffic-state";

const NOT_FOUND_INDEX = -1;

type MessageNamed<Name extends StreamMessage["name"]> = Extract<StreamMessage, { name: Name }>;

type MessageAppliers = {
    readonly [Name in StreamMessage["name"]]: (traffic: TrafficData, message: MessageNamed<Name>) => TrafficData;
};

const MESSAGE_APPLIERS: MessageAppliers = {
    exchange: (traffic, { event, position }) => ({
        ...traffic,
        exchanges: upsertExchange(traffic.exchanges, event),
        lastPosition: position,
    }),
    backend: (traffic, { event, position }) => ({
        ...traffic,
        backends: upsertBackend(traffic.backends, event),
        lastPosition: position,
    }),
    failure: (traffic, { event, position }) => ({ ...traffic, lastFailure: event, lastPosition: position }),
    metrics: (traffic, { event }) => ({ ...traffic, metrics: event }),
};

// O tráfego depois de um evento do stream, sem alterar o anterior: o React compara as referências para redesenhar.
export function applyStreamMessage(traffic: TrafficData, message: StreamMessage): TrafficData {
    // O TypeScript não liga o nome da mensagem à função do mapa escolhida por ele; o mapa garante que combinam.
    const apply = MESSAGE_APPLIERS[message.name] as (traffic: TrafficData, message: StreamMessage) => TrafficData;
    return apply(traffic, message);
}

// Um frevo reiniciado numera o stream de novo desde o começo, e reenvia tudo o que tem: uma posição que não avança vem
// de outro processo, e o tráfego guardado não vale mais. As métricas não têm posição e não dizem nada.
export function comesFromRestartedServer(traffic: TrafficData, message: StreamMessage): boolean {
    return "position" in message && message.position <= traffic.lastPosition;
}

// Uma troca chega duas vezes, ao começar e ao terminar: a segunda toma o lugar da primeira, na mesma ordem.
function upsertExchange(exchanges: readonly ExchangeEvent[], exchange: ExchangeEvent): readonly ExchangeEvent[] {
    return upsert(exchanges, exchange, ({ id }) => id === exchange.id).slice(-RETAINED_EXCHANGES);
}

function upsertBackend(backends: readonly BackendStatus[], backend: BackendStatus): readonly BackendStatus[] {
    return upsert(backends, backend, ({ address }) => address === backend.address);
}

function upsert<Item>(items: readonly Item[], item: Item, isSameItem: (other: Item) => boolean): readonly Item[] {
    const index = items.findIndex(isSameItem);
    if (index === NOT_FOUND_INDEX) {
        return [...items, item];
    }
    return items.with(index, item);
}
