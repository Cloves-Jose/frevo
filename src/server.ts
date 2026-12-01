import net from "node:net";
import { LF } from "./http/constants.js";
import { parseRequest } from "./http/request.js";
import { buildResponse, STATUS_CODE } from "./http/response.js";
import { route } from "./router.js";

export function createHttpServer(): net.Server {
    return net.createServer((socket) => {
        console.log("Nova conexão de", socket.remoteAddress);

        // Assume que a requisição inteira chega em um único evento "data"; a Etapa 3 remove essa limitação.
        socket.on("data", (chunk: Buffer) => handleData(socket, chunk));
        socket.on("error", (error) => console.error("Erro no socket:", error.message));
        socket.on("end", () => console.log("Cliente encerrou a conexão"));
    });
}

function handleData(socket: net.Socket, chunk: Buffer): void {
    const result = parseRequest(chunk);

    if (!result.ok) {
        console.warn("Requisição inválida:", result.error);
        socket.write(buildResponse(STATUS_CODE.BAD_REQUEST, result.error + LF));
        return;
    }

    const { method, target } = result.value;
    console.log(`${method} ${target}`);
    socket.write(route(result.value));
}