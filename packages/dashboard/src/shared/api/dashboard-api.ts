import {
    DASHBOARD_PATH,
    replayPathOf,
    SINCE_PARAM,
    STREAM_EVENT,
    type BackendStatus,
    type ExchangeEvent,
    type FailedExchange,
    type MetricsSample,
    type ReplayStarted,
    type StreamEventName,
    type TrafficSnapshot,
} from "@frevo/events";

// WHATWG HTML §9.2.2: o EventSource que desistiu de reconectar (uma resposta que não é um stream, por exemplo).
const CLOSED_STATE = 2;
const HTTP_ACCEPTED = 202;
const HTTP_NOT_FOUND = 404;

// O que o painel usa do EventSource do navegador: os testes o trocam por um falso.
export interface EventSourceLike {
    readonly readyState: number;
    addEventListener(type: string, listener: (event: Event) => void): void;
    close(): void;
}

// As duas portas do painel para o servidor do dashboard, injetadas: o fetch e o EventSource do navegador.
export interface DashboardTransport {
    fetch: (path: string, init?: RequestInit) => Promise<Response>;
    openEventSource: (url: string) => EventSourceLike;
}

export const BROWSER_TRANSPORT: DashboardTransport = {
    fetch: (path, init) => fetch(path, init),
    openEventSource: (url) => new EventSource(url),
};

// Um evento do stream, já lido. Trocas, backends e a última falha têm posição no stream; as métricas, não: o lastEventId de um evento
// sem id repete o do último que teve, e não diz nada sobre ele.
export type StreamMessage =
    | { name: typeof STREAM_EVENT.EXCHANGE; event: ExchangeEvent; position: number }
    | { name: typeof STREAM_EVENT.BACKEND; event: BackendStatus; position: number }
    | { name: typeof STREAM_EVENT.FAILURE; event: FailedExchange; position: number }
    | { name: typeof STREAM_EVENT.METRICS; event: MetricsSample };

// O que acontece com o stream. Interrompido, o EventSource reconecta sozinho, pelo Last-Event-ID; fechado, ele
// desistiu, e reabrir é com quem o abriu.
export interface StreamHandlers {
    onOpen(): void;
    onMessage(message: StreamMessage): void;
    onInterrupted(): void;
    onClosed(): void;
}

export interface StreamSubscription {
    close(): void;
}

export const REPLAY_OUTCOME = {
    STARTED: "started",
    // A troca saiu das guardadas no servidor (ele mantém as últimas 500), ou o frevo reiniciou.
    MISSING: "missing",
} as const;

// Começada, a repetição é uma troca nova, que chega pelo stream com o id dado aqui.
export type ReplayOutcome = { kind: typeof REPLAY_OUTCOME.STARTED; id: string } | { kind: typeof REPLAY_OUTCOME.MISSING };

// O contrato do @frevo/events visto do painel: o estado inteiro de uma vez, e depois cada mudança; e o pedido para
// repetir uma troca, a única chamada que muda algo.
export interface DashboardApi {
    fetchSnapshot(): Promise<TrafficSnapshot>;
    openStream(since: string, handlers: StreamHandlers): StreamSubscription;
    replayExchange(exchangeId: string): Promise<ReplayOutcome>;
}

type MessageReader = (event: MessageEvent<string>) => StreamMessage;

// O servidor é o próprio frevo, que segue o contrato: o JSON é lido como o tipo que o @frevo/events declara.
const MESSAGE_READERS: Readonly<Record<StreamEventName, MessageReader>> = {
    exchange: (event) => ({ name: STREAM_EVENT.EXCHANGE, event: readData<ExchangeEvent>(event), position: readPosition(event) }),
    backend: (event) => ({ name: STREAM_EVENT.BACKEND, event: readData<BackendStatus>(event), position: readPosition(event) }),
    failure: (event) => ({ name: STREAM_EVENT.FAILURE, event: readData<FailedExchange>(event), position: readPosition(event) }),
    metrics: (event) => ({ name: STREAM_EVENT.METRICS, event: readData<MetricsSample>(event) }),
};

export function createDashboardApi(transport: DashboardTransport = BROWSER_TRANSPORT): DashboardApi {
    return {
        fetchSnapshot: () => fetchSnapshot(transport),
        openStream: (since, handlers) => openStream(transport.openEventSource(serializeStreamUrl(since)), handlers),
        replayExchange: (exchangeId) => replayExchange(transport, exchangeId),
    };
}

// Uma resposta que não é o snapshot (o frevo reiniciando, a porta ocupada por outro programa) é uma falha inesperada.
async function fetchSnapshot(transport: DashboardTransport): Promise<TrafficSnapshot> {
    const response = await transport.fetch(DASHBOARD_PATH.SNAPSHOT);
    if (!response.ok) {
        throw new Error(`O snapshot do tráfego respondeu ${response.status}`);
    }
    return (await response.json()) as TrafficSnapshot;
}

// O 404 é esperado: a troca saiu das guardadas enquanto a pessoa olhava para ela. O resto é uma falha inesperada.
async function replayExchange(transport: DashboardTransport, exchangeId: string): Promise<ReplayOutcome> {
    const response = await transport.fetch(replayPathOf(exchangeId), { method: "POST" });
    if (response.status === HTTP_NOT_FOUND) {
        return { kind: REPLAY_OUTCOME.MISSING };
    }
    if (response.status !== HTTP_ACCEPTED) {
        throw new Error(`A repetição da troca respondeu ${response.status}`);
    }
    const { id } = (await response.json()) as ReplayStarted;
    return { kind: REPLAY_OUTCOME.STARTED, id };
}

// Na primeira conexão, o ?since diz de onde continuar depois do snapshot; numa reconexão, o EventSource manda o
// Last-Event-ID, que o servidor prefere.
function serializeStreamUrl(since: string): string {
    return `${DASHBOARD_PATH.EVENTS}?${new URLSearchParams({ [SINCE_PARAM]: since })}`;
}

function openStream(source: EventSourceLike, handlers: StreamHandlers): StreamSubscription {
    source.addEventListener("open", () => handlers.onOpen());
    source.addEventListener("error", () => reportFailure(source, handlers));
    for (const [name, read] of Object.entries(MESSAGE_READERS)) {
        source.addEventListener(name, (event) => deliverMessage(event, (message) => handlers.onMessage(read(message))));
    }
    return { close: () => source.close() };
}

function reportFailure(source: EventSourceLike, handlers: StreamHandlers): void {
    if (source.readyState === CLOSED_STATE) {
        return handlers.onClosed();
    }
    handlers.onInterrupted();
}

function deliverMessage(event: Event, deliver: (message: MessageEvent<string>) => void): void {
    if (event instanceof MessageEvent) {
        deliver(event);
    }
}

function readData<Data>(event: MessageEvent<string>): Data {
    return JSON.parse(event.data) as Data;
}

function readPosition(event: MessageEvent<string>): number {
    return Number(event.lastEventId);
}
