import type net from "node:net";
import { LF, METHOD } from "./http/constants.js";
import { shouldKeepAlive } from "./http/keep-alive.js";
import type { ConnectionInfo, RequestHandler } from "./http/handler.js";
import { isComplete, PARSE_STATUS, type ProtocolError } from "./http/parse-result.js";
import type { HttpRequest, ParseResult } from "./http/request.js";
import { RequestStream } from "./http/request-stream.js";
import type { HttpResponse } from "./http/response.js";
import { acceptsChunkedResponse } from "./http/response-framing.js";
import { ResponseWriter, type WriteOptions } from "./http/response-writer.js";
import { STATUS_CODE } from "./http/status.js";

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

// O que a conexão precisa saber de fora: quem atende as requisições e quanto tempo esperar pelo cliente.
export interface ConnectionSettings {
    handle: RequestHandler;
    timeouts: ConnectionTimeouts;
}

// Para o setTimeout de um socket, zero desliga o temporizador de ociosidade.
const NO_IDLE_TIMEOUT = 0;
// RFC 7239 §6.3: "unknown" identifica quem não se conhece, como um socket que fechou antes de ser atendido.
const UNKNOWN_REMOTE_ADDRESS = "unknown";

const REQUEST_TIMEOUT: ProtocolError = {
    status: STATUS_CODE.REQUEST_TIMEOUT,
    message: "A requisição não chegou completa dentro do prazo",
};

const INTERNAL_ERROR: HttpResponse = {
    status: STATUS_CODE.INTERNAL_SERVER_ERROR,
    body: "Erro interno ao atender a requisição" + LF,
};

const CLOSE_AFTER_RESPONSE: WriteOptions = { keepAlive: false, includeBody: true, acceptsChunked: false };

type UnansweredResult = Exclude<ParseResult, { kind: typeof PARSE_STATUS.COMPLETE }>;

export class HttpConnection {
    private readonly requestStream = new RequestStream();
    private readonly responseWriter: ResponseWriter;
    private readonly connectionInfo: ConnectionInfo;
    private requestTimer: NodeJS.Timeout | undefined;
    private responding = false;

    constructor(
        private readonly socket: net.Socket,
        private readonly settings: ConnectionSettings,
    ) {
        this.responseWriter = new ResponseWriter(socket);
        // Lido já na chegada: depois que o socket fecha, o endereço do outro lado deixa de estar disponível.
        this.connectionInfo = { remoteAddress: socket.remoteAddress ?? UNKNOWN_REMOTE_ADDRESS };
    }

    start(): void {
        this.socket.setTimeout(this.settings.timeouts.idleMs);
        this.socket.on("data", (chunk: Buffer) => this.receive(chunk));
        this.socket.on("timeout", () => this.closeIdleConnection());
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
    // os bytes que chegam só se acumulam no buffer, e a resposta em andamento os atende quando chegar a vez deles.
    private async processRequests(): Promise<void> {
        if (this.responding) {
            return;
        }
        this.responding = true;
        await this.respondToNextRequest().finally(() => {
            this.responding = false;
        });
    }

    private async respondToNextRequest(): Promise<void> {
        const result = this.requestStream.next();
        if (isComplete(result)) {
            return this.respondAndContinue(result.request);
        }
        this.handleUnansweredRequest(result);
    }

    private async respondAndContinue(request: HttpRequest): Promise<void> {
        this.stopRequestTimer();
        await this.respond(request);
        if (this.socket.writable) {
            await this.respondToNextRequest();
        }
    }

    private async respond(request: HttpRequest): Promise<void> {
        console.log(`${request.method} ${request.target}`);
        const response = await this.handleWithoutIdleTimeout(request);
        // O cliente pode ter desistido enquanto o handler trabalhava; não há mais a quem responder.
        if (!this.socket.writable) {
            return;
        }
        await this.responseWriter.writeResponse(response, chooseWriteOptions(request));
    }

    // Esperar o handler (um backend lento, por exemplo) não é ociosidade do cliente. O relógio volta a contar
    // na escrita da resposta, onde um cliente que parou de ler ainda precisa ser detectado.
    private async handleWithoutIdleTimeout(request: HttpRequest): Promise<HttpResponse> {
        this.socket.setTimeout(NO_IDLE_TIMEOUT);
        const response = await handleSafely(() => this.settings.handle(request, this.connectionInfo));
        this.socket.setTimeout(this.settings.timeouts.idleMs);

        return response;
    }

    // Sem uma requisição completa para atender, resta recusar a inválida ou esperar o resto da que está pela metade.
    private handleUnansweredRequest(result: UnansweredResult): void {
        if (!this.socket.writable) {
            return;
        }
        if (result.kind === PARSE_STATUS.INVALID) {
            return this.rejectAndClose(result.error);
        }
        this.startRequestTimerIfWaiting();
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
    private closeIdleConnection(): void {
        if (this.isClientStalled()) {
            this.socket.destroy();
        } else if (this.requestStream.hasPendingBytes()) {
            this.rejectAndClose(REQUEST_TIMEOUT);
        } else {
            this.socket.end();
        }
    }

    // Ociosa durante uma resposta, ou depois do nosso FIN, significa um cliente que parou de ler ou de fechar.
    private isClientStalled(): boolean {
        return this.responding || this.socket.writableEnded;
    }

    // O prazo só é iniciado, nunca renovado, a cada pedaço: renovar deixaria um cliente lento adiá-lo para sempre.
    private startRequestTimerIfWaiting(): void {
        if (this.shouldStartRequestTimer()) {
            this.requestTimer = setTimeout(() => this.rejectAndClose(REQUEST_TIMEOUT), this.settings.timeouts.requestMs);
        }
    }

    private shouldStartRequestTimer(): boolean {
        return this.requestStream.hasPendingBytes() && this.requestTimer === undefined;
    }

    private stopRequestTimer(): void {
        clearTimeout(this.requestTimer);
        this.requestTimer = undefined;
    }
}

// RFC 9110 §9.3.2: HEAD recebe a mesma resposta que o GET, mas sem o corpo.
function chooseWriteOptions(request: HttpRequest): WriteOptions {
    return {
        keepAlive: shouldKeepAlive(request),
        includeBody: request.method !== METHOD.HEAD,
        acceptsChunked: acceptsChunkedResponse(request),
    };
}

// Um erro inesperado no handler vira 500. A requisição já foi lida por inteiro, então o enquadramento
// da conexão continua íntegro e ela pode seguir aberta.
async function handleSafely(answer: () => Promise<HttpResponse>): Promise<HttpResponse> {
    try {
        return await answer();
    } catch (error) {
        return logAndBuildInternalError(error);
    }
}

function logAndBuildInternalError(error: unknown): HttpResponse {
    console.error("Erro ao atender a requisição:", error);
    return INTERNAL_ERROR;
}
