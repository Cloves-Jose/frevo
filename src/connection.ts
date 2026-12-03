import type net from "node:net";
import { LF, METHOD } from "./http/constants.js";
import { shouldKeepAlive } from "./http/keep-alive.js";
import { PARSE_STATUS, type ProtocolError } from "./http/parse-result.js";
import type { HttpRequest, ParseResult } from "./http/request.js";
import { RequestStream } from "./http/request-stream.js";
import type { HttpResponse } from "./http/response.js";
import { ResponseWriter, type WriteOptions } from "./http/response-writer.js";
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

const INTERNAL_ERROR: HttpResponse = {
    status: STATUS_CODE.INTERNAL_SERVER_ERROR,
    body: "Erro interno ao atender a requisição" + LF,
};

const CLOSE_AFTER_RESPONSE: WriteOptions = { keepAlive: false, includeBody: true };

export class HttpConnection {
    private readonly requestStream = new RequestStream();
    private readonly responseWriter: ResponseWriter;
    private requestTimer: NodeJS.Timeout | undefined;
    private responding = false;

    constructor(
        private readonly socket: net.Socket,
        private readonly timeouts: ConnectionTimeouts,
    ) {
        this.responseWriter = new ResponseWriter(socket);
    }

    start(): void {
        this.socket.setTimeout(this.timeouts.idleMs);
        this.socket.on("data", (chunk: Buffer) => this.receive(chunk));
        this.socket.on("timeout", () => this.handleIdleTimeout());
        this.socket.on("close", () => this.stopRequestTimer());
        this.socket.on("error", (error) => console.error("Erro no socket:", error.message));
        this.socket.on("end", () => console.log("Cliente encerrou a conexão"));
    }

    private receive(chunk: Buffer): void {
        if (!this.socket.writable) {
            return;
        }
        this.requestStream.append(chunk);
        this.processRequests().catch((error: unknown) => this.abort(error));
    }

    // RFC 9112 §9.3.2: as respostas saem na ordem das requisições. Enquanto uma está sendo respondida,
    // os bytes que chegam só se acumulam no buffer, e o laço em andamento os atende quando chegar a vez deles.
    private async processRequests(): Promise<void> {
        if (this.responding) {
            return;
        }
        this.responding = true;
        const result = await this.respondToCompleteRequests().finally(() => {
            this.responding = false;
        });

        if (!this.socket.writable) {
            return;
        }
        if (result.kind === PARSE_STATUS.INVALID) {
            this.rejectAndClose(result.error);
            return;
        }
        this.startRequestTimerIfWaiting();
    }

    private async respondToCompleteRequests(): Promise<ParseResult> {
        let result = this.requestStream.next();
        while (result.kind === PARSE_STATUS.COMPLETE) {
            this.stopRequestTimer();
            await this.respond(result.request);
            if (!this.socket.writable) {
                return result;
            }
            result = this.requestStream.next();
        }

        return result;
    }

    private async respond(request: HttpRequest): Promise<void> {
        console.log(`${request.method} ${request.target}`);
        // RFC 9110 §9.3.2: HEAD recebe a mesma resposta que o GET, mas sem o corpo.
        const options = { keepAlive: shouldKeepAlive(request), includeBody: request.method !== METHOD.HEAD };
        const response = await routeSafely(request);

        await this.responseWriter.writeResponse(response, options);
    }

    // Depois de uma rejeição não há fronteira confiável para a próxima requisição (a cabeça é inválida
    // ou o corpo não foi lido), então a conexão é encerrada.
    private rejectAndClose(error: ProtocolError): void {
        console.warn(`Requisição rejeitada com ${error.status}:`, error.message);
        this.stopRequestTimer();
        const response = { status: error.status, body: error.message + LF };
        this.responseWriter.writeResponse(response, CLOSE_AFTER_RESPONSE).catch((cause: unknown) => this.abort(cause));
    }

    // Com o cabeçalho já enviado não há como avisar o cliente de uma falha no meio do corpo: resta derrubar
    // a conexão, e o cliente percebe pelo Content-Length que a resposta veio incompleta.
    private abort(error: unknown): void {
        console.error("Conexão abortada:", error instanceof Error ? error.message : error);
        this.socket.destroy();
    }

    // RFC 9112 §9.5: a conexão ociosa pode ser fechada a qualquer momento; só quem já começou a enviar recebe 408.
    // Ociosa durante uma resposta, ou depois do nosso FIN, significa um cliente que parou de ler ou de fechar.
    private handleIdleTimeout(): void {
        if (this.responding || this.socket.writableEnded) {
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
        const waiting = this.socket.writable && this.requestStream.hasPendingBytes();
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

// Um erro inesperado no handler vira 500. A requisição já foi lida por inteiro, então o enquadramento
// da conexão continua íntegro e ela pode seguir aberta.
async function routeSafely(request: HttpRequest): Promise<HttpResponse> {
    try {
        return await route(request);
    } catch (error) {
        return logAndBuildInternalError(error);
    }
}

function logAndBuildInternalError(error: unknown): HttpResponse {
    console.error("Erro ao atender a requisição:", error);
    return INTERNAL_ERROR;
}
