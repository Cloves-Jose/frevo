import net from "node:net";
import { LF } from "./http/constants.js";
import { PARSE_STATUS, type HttpRequest, type ProtocolError } from "./http/request.js";
import { RequestStream } from "./http/request-stream.js";
import { buildResponse } from "./http/response.js";
import { route } from "./router.js";

export function createHttpServer(): net.Server {
    return net.createServer((socket) => {
        console.log("Nova conexão de", socket.remoteAddress);
        const requestStream = new RequestStream();

        socket.on("data", (chunk: Buffer) => handleData(socket, requestStream, chunk));
        socket.on("error", (error) => console.error("Erro no socket:", error.message));
        socket.on("end", () => console.log("Cliente encerrou a conexão"));
    });
}

function handleData(socket: net.Socket, requestStream: RequestStream, chunk: Buffer): void {
    if (socket.writableEnded) {
        return;
    }
    requestStream.append(chunk);

    let result = requestStream.next();
    while (result.kind === PARSE_STATUS.COMPLETE) {
        respond(socket, result.request);
        result = requestStream.next();
    }

    if (result.kind === PARSE_STATUS.INVALID) {
        rejectAndClose(socket, result.error);
    }
}

function respond(socket: net.Socket, request: HttpRequest): void {
    console.log(`${request.method} ${request.target}`);
    socket.write(route(request));
}

// Depois de uma rejeição não há fronteira confiável para a próxima requisição (a cabeça é inválida
// ou o corpo não foi lido), então a conexão é encerrada.
function rejectAndClose(socket: net.Socket, error: ProtocolError): void {
    console.warn(`Requisição rejeitada com ${error.status}:`, error.message);
    socket.end(buildResponse(error.status, error.message + LF));
}
