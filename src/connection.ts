import type net from "node:net";
import { LF, METHOD } from "./http/constants.js";
import { shouldKeepAlive } from "./http/keep-alive.js";
import { PARSE_STATUS, type HttpRequest, type ParseResult, type ProtocolError } from "./http/request.js";
import { RequestStream } from "./http/request-stream.js";
import { serializeResponse } from "./http/response.js";
import { STATUS_CODE } from "./http/status.js";
import { route } from "./router.js";

export interface ConnectionTimeouts {
    idleMs: number;
    requestMs: number;
}

export const DEFAULT_TIMEOUTS: ConnectionTimeouts = {
    // O mesmo padrão do Node: reaproveita a conexão sem prender recursos de clientes que sumiram.
    idleMs: 5_000,
    // Prazo para a requisição chegar inteira desde o primeiro byte; barra quem envia devagar de propósito (slowloris).
    requestMs: 30_000,
};

const REQUEST_TIMEOUT: ProtocolError = {
    status: STATUS_CODE.REQUEST_TIMEOUT,
    message: "A requisição não chegou completa dentro do prazo",
};

export class HttpConnection {
    private readonly requestStream = new RequestStream();
    private requestTimer: NodeJS.Timeout | undefined;

    constructor(
        private readonly socket: net.Socket,
        private readonly timeouts: ConnectionTimeouts,
    ) {}

    start(): void {
        this.socket.setTimeout(this.timeouts.idleMs);
        this.socket.on("data", (chunk: Buffer) => this.receive(chunk));
        this.socket.on("timeout", () => this.handleIdleTimeout());
        this.socket.on("close", () => this.stopRequestTimer());
        this.socket.on("error", (error) => console.error("Erro no socket:", error.message));
        this.socket.on("end", () => console.log("Cliente encerrou a conexão"));
    }

    private receive(chunk: Buffer): void {
        if (this.socket.writableEnded) {
            return;
        }
        this.requestStream.append(chunk);

        const result = this.respondToCompleteRequests();
        if (result.kind === PARSE_STATUS.INVALID) {
            this.rejectAndClose(result.error);
            return;
        }
        this.startRequestTimerIfWaiting();
    }

    private respondToCompleteRequests(): ParseResult {
        let result = this.requestStream.next();
        while (result.kind === PARSE_STATUS.COMPLETE) {
            this.stopRequestTimer();
            this.respond(result.request);
            if (this.socket.writableEnded) {
                return result;
            }
            result = this.requestStream.next();
        }

        return result;
    }

    private respond(request: HttpRequest): void {
        console.log(`${request.method} ${request.target}`);
        const keepAlive = shouldKeepAlive(request);
        // RFC 9110 §9.3.2: HEAD recebe a mesma resposta que o GET, mas sem o corpo.
        const includeBody = request.method !== METHOD.HEAD;
        const response = serializeResponse(route(request), { keepAlive, includeBody });

        if (keepAlive) {
            this.socket.write(response);
        } else {
            this.socket.end(response);
        }
    }

    // Depois de uma rejeição não há fronteira confiável para a próxima requisição (a cabeça é inválida
    // ou o corpo não foi lido), então a conexão é encerrada.
    private rejectAndClose(error: ProtocolError): void {
        console.warn(`Requisição rejeitada com ${error.status}:`, error.message);
        this.stopRequestTimer();
        const response = { status: error.status, body: error.message + LF };
        this.socket.end(serializeResponse(response, { keepAlive: false, includeBody: true }));
    }

    // RFC 9112 §9.5: a conexão ociosa pode ser fechada a qualquer momento; só quem já começou a enviar recebe 408.
    // Se a escrita já foi encerrada, o cliente não fechou o lado dele a tempo e a conexão é destruída.
    private handleIdleTimeout(): void {
        if (this.socket.writableEnded) {
            this.socket.destroy();
            return;
        }
        if (this.requestStream.hasPendingBytes()) {
            this.rejectAndClose(REQUEST_TIMEOUT);
            return;
        }
        this.socket.end();
    }

    // O prazo só é iniciado, nunca renovado, a cada pedaço: renovar deixaria um cliente lento adiá-lo para sempre.
    private startRequestTimerIfWaiting(): void {
        const waiting = !this.socket.writableEnded && this.requestStream.hasPendingBytes();
        if (!waiting || this.requestTimer !== undefined) {
            return;
        }
        this.requestTimer = setTimeout(() => this.rejectAndClose(REQUEST_TIMEOUT), this.timeouts.requestMs);
    }

    private stopRequestTimer(): void {
        clearTimeout(this.requestTimer);
        this.requestTimer = undefined;
    }
}
