import net from "node:net";
import { DEFAULT_TIMEOUTS, HttpConnection, type ConnectionTimeouts } from "./connection.js";
import type { RequestHandler } from "./http/handler.js";

export function createHttpServer(handle: RequestHandler, timeouts: ConnectionTimeouts = DEFAULT_TIMEOUTS): net.Server {
    return net.createServer((socket) => {
        console.log("Nova conexão de", socket.remoteAddress);
        new HttpConnection(socket, { handle, timeouts }).start();
    });
}
