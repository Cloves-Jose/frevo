import { FALLBACK_LOCALE } from "@frevo/events";
import net from "node:net";
import { DEFAULT_TIMEOUTS, HttpConnection, type ConnectionSettings } from "./connection.js";
import type { RequestHandler } from "./http/handler.js";
import { MAX_BODY_BYTES } from "./http/limits.js";
import { respondToRefusalsIn } from "./http/refusal.js";
import { FREVO_MESSAGES } from "./messages.js";
import { MONOTONIC_CLOCK } from "./shared/clock.js";
import { DEFAULT_LOGGER } from "./shared/logger.js";

// O que, além do handler, muda de um servidor para outro; o resto fica com os padrões.
export type ServerOptions = Partial<Omit<ConnectionSettings, "handle">>;

// Um servidor TCP que entrega cada conexão a uma HttpConnection e sabe encerrar sem interromper o que está no meio.
export class HttpServer extends net.Server {
    private readonly openConnections = new Set<HttpConnection>();

    constructor(private readonly settings: ConnectionSettings) {
        super();
        this.on("connection", (socket: net.Socket) => this.attend(socket));
    }

    // Para de aceitar conexões, deixa cada uma terminar a resposta em andamento e, no fim do prazo, corta as que
    // sobraram (um stream de eventos e um WebSocket não terminam sozinhos). Devolve quantas foram cortadas.
    async shutDown(deadlineMs: number): Promise<number> {
        let cutCount = 0;
        const timer = setTimeout(() => (cutCount = this.cutConnections()), deadlineMs);
        await this.closeFinishingConnections();
        clearTimeout(timer);
        return cutCount;
    }

    // O close do Node só avisa quando a última conexão fecha; com erro, se o servidor nem chegou a ouvir na porta, e
    // aí também não há o que esperar.
    private closeFinishingConnections(): Promise<void> {
        const closed = new Promise<void>((resolve) => this.close(() => resolve()));
        this.openConnections.forEach((connection) => connection.closeWhenDone());
        return closed;
    }

    private cutConnections(): number {
        const count = this.openConnections.size;
        this.openConnections.forEach((connection) => connection.cut());
        return count;
    }

    // O algoritmo de Nagle (RFC 896) guarda um envio pequeno até a confirmação do anterior, que o cliente atrasa uns 40 ms
    // no Linux: o corpo de uma resposta esperaria isso depois da cabeça, numa conexão persistente.
    private attend(socket: net.Socket): void {
        socket.setNoDelay(true);
        this.settings.logger.debug(FREVO_MESSAGES.newConnection(String(socket.remoteAddress)), { client: socket.remoteAddress });
        const connection = new HttpConnection(socket, this.settings);
        this.openConnections.add(connection);
        socket.once("close", () => this.openConnections.delete(connection));
        connection.start();
    }
}

export function createHttpServer(handle: RequestHandler, options: ServerOptions = {}): HttpServer {
    const { locale = FALLBACK_LOCALE } = options;
    return new HttpServer({
        refuse: respondToRefusalsIn(locale),
        timeouts: DEFAULT_TIMEOUTS,
        maxBodyBytes: MAX_BODY_BYTES,
        clock: MONOTONIC_CLOCK,
        logger: DEFAULT_LOGGER,
        locale,
        ...options,
        handle,
    });
}

// Conta as conexões abertas pelo próprio servidor, sem perguntar ao sistema: o getConnections do Node é assíncrono.
export function trackOpenConnections(server: net.Server): () => number {
    let open = 0;
    server.on("connection", (socket) => {
        open += 1;
        socket.once("close", () => (open -= 1));
    });
    return () => open;
}
