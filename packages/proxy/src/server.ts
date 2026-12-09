import net from "node:net";
import { DEFAULT_TIMEOUTS, HttpConnection, type ConnectionSettings } from "./connection.js";
import type { RequestHandler } from "./http/handler.js";
import { RESPOND_TO_REFUSAL } from "./http/refusal.js";
import { MONOTONIC_CLOCK } from "./shared/clock.js";
import { DEFAULT_LOGGER } from "./shared/logger.js";

// O que, além do handler, muda de um servidor para outro; o resto fica com os padrões.
export type ServerOptions = Partial<Omit<ConnectionSettings, "handle">>;

export function createHttpServer(handle: RequestHandler, options: ServerOptions = {}): net.Server {
    const settings: ConnectionSettings = {
        refuse: RESPOND_TO_REFUSAL,
        timeouts: DEFAULT_TIMEOUTS,
        clock: MONOTONIC_CLOCK,
        logger: DEFAULT_LOGGER,
        ...options,
        handle,
    };
    return net.createServer((socket) => {
        settings.logger.debug(`Nova conexão de ${socket.remoteAddress}`, { client: socket.remoteAddress });
        new HttpConnection(socket, settings).start();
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
