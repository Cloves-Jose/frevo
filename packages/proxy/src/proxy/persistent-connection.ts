import type net from "node:net";
import type { BackendAddress } from "./backend-address.js";
import { connectToBackend } from "./backend-connection.js";
import { describeConnectionError, describeUnexpectedClose, type BackendFailure } from "./backend-failure.js";

// Quem recebe o que chega pela conexão. Muda ao longo dela: a troca, até a cabeça da resposta; o corpo, até ele terminar;
// e o pool, enquanto ela espera a próxima requisição.
export interface ConnectionListener {
    receive(received: Buffer): void;
    receiveEnd(): void;
    receiveFailure(failure: BackendFailure): void;
}

// Para o setTimeout de um socket, zero desliga o prazo.
const NO_TIMEOUT = 0;
const IGNORE = (): void => undefined;
const DETACHED: ConnectionListener = { receive: IGNORE, receiveEnd: IGNORE, receiveFailure: IGNORE };

// Uma conexão TCP com um backend, que atende uma requisição por vez e pode atender várias. Os eventos do socket são
// ouvidos uma vez só, do início ao fim: um erro nunca fica sem ouvinte (o que derrubaria o processo), nem numa conexão
// parada.
export class PersistentConnection {
    readonly socket: net.Socket;
    private opened = false;
    private listener = DETACHED;
    private onExpired = IGNORE;

    constructor(readonly backend: BackendAddress) {
        this.socket = connectToBackend(backend).once("connect", () => this.markOpened());
        this.forwardEvents();
    }

    get isOpen(): boolean {
        return this.opened;
    }

    deliverTo(listener: ConnectionListener): void {
        this.listener = listener;
    }

    // Depois de entregue a um túnel, a conexão é de quem a recebeu.
    detach(): void {
        this.listener = DETACHED;
    }

    // Quanto a conexão pode ficar em silêncio. O prazo novo substitui o anterior.
    expireAfter(silenceMs: number, onExpired: () => void): void {
        this.onExpired = onExpired;
        this.socket.setTimeout(silenceMs);
    }

    neverExpire(): void {
        this.expireAfter(NO_TIMEOUT, IGNORE);
    }

    close(): void {
        this.socket.destroy();
    }

    private markOpened(): void {
        this.opened = true;
    }

    private forwardEvents(): void {
        this.socket.on("data", (chunk: Buffer) => this.listener.receive(chunk));
        this.socket.on("end", () => this.listener.receiveEnd());
        this.socket.on("timeout", () => this.onExpired());
        this.socket.on("error", (error) => this.listener.receiveFailure(describeConnectionError(error, this.backend)));
        this.socket.on("close", () => this.listener.receiveFailure(describeUnexpectedClose(this.backend)));
    }
}
