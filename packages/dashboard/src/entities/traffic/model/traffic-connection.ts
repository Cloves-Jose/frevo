import type { TrafficSnapshot } from "@frevo/events";

import type { DashboardApi, ReplayOutcome, StreamMessage, StreamSubscription } from "../../../shared/api";
import { applyStreamMessage, comesFromRestartedServer } from "./stream-messages";
import {
    CONNECTION_STATUS,
    INITIAL_TRAFFIC_STATE,
    trafficFromSnapshot,
    type ConnectionStatus,
    type TrafficData,
    type TrafficState,
} from "./traffic-state";

// Quanto esperar para tentar de novo quando o servidor não responde ou o EventSource desiste: o bastante para não
// martelar um frevo que está reiniciando, e pouco para o painel voltar logo.
export const RESYNC_DELAY_MS = 2_000;

type Listener = () => void;

// Quando avisar quem assina. O estado muda na hora, a cada evento; o aviso pode esperar.
export type NotificationSchedule = (notify: () => void) => void;

// Um aviso por quadro: os eventos que chegam juntos (uma rajada, o reenvio depois de uma reconexão) redesenham a tela
// uma vez só. Com a aba escondida, o navegador não pinta, e o aviso espera a pessoa voltar.
export const ONCE_PER_FRAME: NotificationSchedule = (notify) => {
    requestAnimationFrame(notify);
};

// Uma sincronização: o snapshot e depois o stream a partir dele, ou a espera para tentar de novo.
interface Synchronization {
    stream?: StreamSubscription;
    retry?: ReturnType<typeof setTimeout>;
}

// O tráfego do frevo mantido em dia: carrega o snapshot, segue o stream e avisa quem assina a cada mudança. Pode
// parar e recomeçar (o StrictMode do React monta, desmonta e monta de novo).
export class TrafficConnection {
    private state: TrafficState = INITIAL_TRAFFIC_STATE;
    private readonly listeners = new Set<Listener>();
    private current: Synchronization | undefined;
    private notificationPending = false;

    constructor(
        private readonly api: DashboardApi,
        private readonly scheduleNotification: NotificationSchedule = ONCE_PER_FRAME,
    ) {}

    readonly subscribe = (listener: Listener): (() => void) => {
        this.listeners.add(listener);
        return () => this.listeners.delete(listener);
    };

    readonly getState = (): TrafficState => this.state;

    // Um pedido ao servidor, que não muda o estado: a troca nova chega pelo stream, como qualquer outra.
    readonly replayExchange = (exchangeId: string): Promise<ReplayOutcome> => this.api.replayExchange(exchangeId);

    start(): void {
        if (this.current === undefined) {
            this.synchronize();
        }
    }

    stop(): void {
        if (this.current !== undefined) {
            endSynchronization(this.current);
        }
        this.current = undefined;
    }

    private synchronize(): void {
        this.stop();
        const sync: Synchronization = {};
        this.current = sync;
        this.api.fetchSnapshot().then(
            (snapshot) => this.whenCurrent(sync, () => this.followStream(sync, snapshot)),
            () => this.whenCurrent(sync, () => this.retryLater(sync)),
        );
    }

    // O snapshot chega depois de um tempo: se a sincronização foi trocada ou parada nesse meio-tempo, ele é descartado.
    private whenCurrent(sync: Synchronization, action: () => void): void {
        if (this.current === sync) {
            action();
        }
    }

    private followStream(sync: Synchronization, snapshot: TrafficSnapshot): void {
        this.update({ ...this.state, traffic: trafficFromSnapshot(snapshot) });
        sync.stream = this.api.openStream(snapshot.lastEventId, {
            onOpen: () => this.changeConnection(CONNECTION_STATUS.LIVE),
            onMessage: (message) => this.receive(message),
            onInterrupted: () => this.changeConnection(CONNECTION_STATUS.RECONNECTING),
            onClosed: () => this.retryLater(sync),
        });
    }

    private receive(message: StreamMessage): void {
        const traffic = this.requireTraffic();
        if (comesFromRestartedServer(traffic, message)) {
            return this.resynchronize();
        }
        this.update({ ...this.state, traffic: applyStreamMessage(traffic, message) });
    }

    // O stream só abre depois do snapshot: um evento sem tráfego carregado é um erro de programação.
    private requireTraffic(): TrafficData {
        if (this.state.traffic === undefined) {
            throw new Error("O stream entregou um evento antes do snapshot");
        }
        return this.state.traffic;
    }

    // O tráfego que o painel mostra continua o do snapshot anterior até chegar o novo, que o substitui inteiro.
    private resynchronize(): void {
        this.changeConnection(CONNECTION_STATUS.RECONNECTING);
        this.synchronize();
    }

    private retryLater(sync: Synchronization): void {
        this.changeConnection(CONNECTION_STATUS.RECONNECTING);
        sync.retry = setTimeout(() => this.synchronize(), RESYNC_DELAY_MS);
    }

    private changeConnection(connection: ConnectionStatus): void {
        this.update({ ...this.state, connection });
    }

    private update(state: TrafficState): void {
        this.state = state;
        this.requestNotification();
    }

    // Um aviso já agendado leva o estado mais novo quando sair: os eventos do meio não precisam de um próprio.
    private requestNotification(): void {
        if (this.notificationPending) return;
        this.notificationPending = true;
        this.scheduleNotification(() => this.notifyListeners());
    }

    private notifyListeners(): void {
        this.notificationPending = false;
        this.listeners.forEach((listener) => listener());
    }
}

function endSynchronization(sync: Synchronization): void {
    sync.stream?.close();
    clearTimeout(sync.retry);
}
