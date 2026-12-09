import net from "node:net";
import { DEFAULT_TIMEOUTS, HttpConnection, type ConnectionTimeouts } from "./connection.js";
import type { RequestHandler } from "./http/handler.js";

export function createHttpServer(handle: RequestHandler, timeouts: ConnectionTimeouts = DEFAULT_TIMEOUTS): net.Server {
    return net.createServer((socket) => {
        console.log("Nova conexão de", socket.remoteAddress);
        new HttpConnection(socket, { handle, timeouts }).start();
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
