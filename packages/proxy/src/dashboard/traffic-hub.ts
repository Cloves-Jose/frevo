import type { ExchangeEvent, TrafficSnapshot } from "@frevo/events";
import type { TrafficRecorder } from "../traffic/traffic-settings.js";

// Decisão do dashboard: as últimas 500 trocas bastam para a tela de tráfego ao vivo e cabem na memória sem pensar nisso.
const RETAINED_EXCHANGES = 500;
// Nenhum evento ainda: o primeiro recebe a posição 1.
const STREAM_START = 0;

// Um evento e o lugar dele no stream. A posição cresce a cada evento, inclusive entre os dois de uma mesma troca: é o
// id do SSE, que o painel devolve no Last-Event-ID para continuar de onde parou.
export interface StreamEntry {
    position: number;
    event: ExchangeEvent;
}

export type StreamListener = (entry: StreamEntry) => void;
export type Unsubscribe = () => void;

// Recebe os eventos de tráfego, guarda o estado mais novo das trocas recentes e repassa cada evento a quem assina.
export class TrafficHub implements TrafficRecorder {
    // Pelo id da troca: o evento final substitui o inicial, e a troca continua no lugar em que chegou.
    private readonly exchanges = new Map<string, StreamEntry>();
    private readonly listeners = new Set<StreamListener>();
    private lastPosition = STREAM_START;

    constructor(private readonly capacity = RETAINED_EXCHANGES) {}

    record(event: ExchangeEvent): void {
        this.lastPosition += 1;
        const entry = { position: this.lastPosition, event };
        this.retain(entry);
        this.listeners.forEach((listener) => listener(entry));
    }

    snapshot(): TrafficSnapshot {
        return { exchanges: [...this.exchanges.values()].map(({ event }) => event), lastEventId: String(this.lastPosition) };
    }

    currentPosition(): number {
        return this.lastPosition;
    }

    // O que o painel perdeu depois da posição dada, em ordem. De uma troca que mudou nesse meio-tempo, só o estado
    // mais novo. Uma posição à frente da última veio de um frevo que já foi reiniciado: o painel recebe tudo.
    entriesAfter(position: number): StreamEntry[] {
        const start = position > this.lastPosition ? STREAM_START : position;
        return [...this.exchanges.values()].filter((entry) => entry.position > start).sort(byPosition);
    }

    subscribe(listener: StreamListener): Unsubscribe {
        this.listeners.add(listener);
        return () => this.listeners.delete(listener);
    }

    private retain(entry: StreamEntry): void {
        this.exchanges.set(entry.event.id, entry);
        this.evictOldest();
    }

    // Uma troca a mais que a capacidade: sai a que chegou primeiro, que é a primeira do Map.
    private evictOldest(): void {
        if (this.exchanges.size <= this.capacity) {
            return;
        }
        const [oldestId = ""] = this.exchanges.keys();
        this.exchanges.delete(oldestId);
    }
}

function byPosition(first: StreamEntry, second: StreamEntry): number {
    return first.position - second.position;
}
