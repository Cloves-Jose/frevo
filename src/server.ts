import net from "node:net";
import { DEFAULT_TIMEOUTS, HttpConnection, type ConnectionTimeouts } from "./connection.js";

export function createHttpServer(timeouts: ConnectionTimeouts = DEFAULT_TIMEOUTS): net.Server {
    return net.createServer((socket) => {
        console.log("Nova conexão de", socket.remoteAddress);
        new HttpConnection(socket, timeouts).start();
    });
}
