import { STREAM_EVENT, type BackendStatus, type ExchangeEvent, type MetricsSample } from "@frevo/events";
import type { TrafficRecorder } from "../traffic/traffic-settings.js";

// Decisão do dashboard: as últimas 500 trocas bastam para a tela de tráfego ao vivo e cabem na memória sem pensar nisso.
const RETAINED_EXCHANGES = 500;
// Nenhum evento ainda: o primeiro recebe a posição 1.
const STREAM_START = 0;

// O nome do evento no SSE e os dados dele, no formato do @frevo/events.
export type StreamEvent =
    | { name: typeof STREAM_EVENT.EXCHANGE; data: ExchangeEvent }
    | { name: typeof STREAM_EVENT.BACKEND; data: BackendStatus }
    | { name: typeof STREAM_EVENT.METRICS; data: MetricsSample };

// O que chega a quem assina. Só o que tem estado (trocas e backends) recebe posição: é o id do SSE, que o painel
// devolve no Last-Event-ID para continuar de onde parou. As métricas vão sem, porque a próxima chega em 1 s.
export interface StreamMessage {
    event: StreamEvent;
    position?: number;
}

// Um evento guardado para o reenvio: sempre com posição, que cresce a cada evento, inclusive entre os dois de uma troca.
export interface StreamEntry extends StreamMessage {
    position: number;
}

export type StreamListener = (message: StreamMessage) => void;
export type Unsubscribe = () => void;

// Recebe os eventos do frevo, guarda o estado mais novo das trocas recentes e dos backends que mudaram, e repassa
// cada evento a quem assina.
export class TrafficHub implements TrafficRecorder {
    // Pelo id da troca: o evento final substitui o inicial, e a troca continua no lugar em que chegou.
    private readonly exchanges = new Map<string, StreamEntry>();
    // Pelo endereço: só a transição mais nova de cada backend interessa a quem reconecta.
    private readonly backends = new Map<string, StreamEntry>();
    private readonly listeners = new Set<StreamListener>();
    private lastPosition = STREAM_START;

    constructor(private readonly capacity = RETAINED_EXCHANGES) {}

    record(event: ExchangeEvent): void {
        this.retain(this.exchanges, { key: event.id, event: { name: STREAM_EVENT.EXCHANGE, data: event } });
        this.evictOldest();
    }

    recordBackend(status: BackendStatus): void {
        this.retain(this.backends, { key: status.address, event: { name: STREAM_EVENT.BACKEND, data: status } });
    }

    publishMetrics(sample: MetricsSample): void {
        this.broadcast({ event: { name: STREAM_EVENT.METRICS, data: sample } });
    }

    listExchanges(): ExchangeEvent[] {
        return [...this.exchanges.values()].flatMap(({ event }) => (event.name === STREAM_EVENT.EXCHANGE ? [event.data] : []));
    }

    currentPosition(): number {
        return this.lastPosition;
    }

    // O que o painel perdeu depois da posição dada, em ordem. De uma troca ou de um backend que mudou nesse meio-tempo,
    // só o estado mais novo. Uma posição à frente da última veio de um frevo que já foi reiniciado: o painel recebe tudo.
    entriesAfter(position: number): StreamEntry[] {
        const start = position > this.lastPosition ? STREAM_START : position;
        return [...this.exchanges.values(), ...this.backends.values()].filter((entry) => entry.position > start).sort(byPosition);
    }

    subscribe(listener: StreamListener): Unsubscribe {
        this.listeners.add(listener);
        return () => this.listeners.delete(listener);
    }

    private retain(store: Map<string, StreamEntry>, { key, event }: KeyedEvent): void {
        this.lastPosition += 1;
        const entry = { position: this.lastPosition, event };
        store.set(key, entry);
        this.broadcast(entry);
    }

    private broadcast(message: StreamMessage): void {
        this.listeners.forEach((listener) => listener(message));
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

// O evento e a chave sob a qual ele substitui o anterior da mesma troca ou do mesmo backend.
interface KeyedEvent {
    key: string;
    event: StreamEvent;
}

function byPosition(first: StreamEntry, second: StreamEntry): number {
    return first.position - second.position;
}
