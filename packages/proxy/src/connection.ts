import type net from "node:net";
import { METHOD } from "./http/constants.js";
import { shouldKeepAlive } from "./http/keep-alive.js";
import type { ConnectionInfo, RequestHandler } from "./http/handler.js";
import { isComplete, PARSE_STATUS, type ProtocolError } from "./http/parse-result.js";
import type { HttpRequest, ParseResult } from "./http/request.js";
import type { Refusal, RefusalHandler } from "./http/refusal.js";
import { RequestDeadline } from "./http/request-deadline.js";
import { RequestStream } from "./http/request-stream.js";
import { discardResponse, INTERNAL_ERROR_RESPONSE, isProtocolSwitch, type HandlerResponse, type HttpResponse, type ProtocolSwitch } from "./http/response.js";
import { acceptsChunkedResponse } from "./http/response-framing.js";
import { ResponseWriter, type WriteOptions } from "./http/response-writer.js";
import { STATUS_CODE } from "./http/status.js";
import type { Clock } from "./shared/clock.js";
import { describeError, type Logger } from "./shared/logger.js";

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

// O que a conexão precisa saber de fora: quem atende as requisições, como responder às que ela mesma recusa, quanto
// tempo esperar pelo cliente, o relógio que mede essa espera e onde escrever o que acontece com ela.
export interface ConnectionSettings {
    handle: RequestHandler;
    refuse: RefusalHandler;
    timeouts: ConnectionTimeouts;
    clock: Clock;
    logger: Logger;
}

// Para o setTimeout de um socket, zero desliga o temporizador de ociosidade.
const NO_TIMEOUT = 0;
// RFC 7239 §6.3: "unknown" identifica quem não se conhece, como um socket que fechou antes de ser atendido.
const UNKNOWN_REMOTE_ADDRESS = "unknown";

const REQUEST_TIMEOUT: ProtocolError = {
    status: STATUS_CODE.REQUEST_TIMEOUT,
    message: "A requisição não chegou completa dentro do prazo",
};

const CLOSE_AFTER_RESPONSE: WriteOptions = { keepAlive: false, includeBody: true, acceptsChunked: false };

type UnansweredResult = Exclude<ParseResult, { kind: typeof PARSE_STATUS.COMPLETE }>;

export class HttpConnection {
    private readonly requestStream = new RequestStream();
    private readonly responseWriter: ResponseWriter;
    private readonly connectionInfo: ConnectionInfo;
    private readonly deadline: RequestDeadline;
    private responding = false;
    // Guardado para que possa ser retirado quando a conexão for entregue a outro protocolo.
    private readonly receiveChunk = (chunk: Buffer): void => this.receive(chunk);

    constructor(
        private readonly socket: net.Socket,
        private readonly settings: ConnectionSettings,
    ) {
        this.responseWriter = new ResponseWriter(socket);
        this.deadline = new RequestDeadline({ timeoutMs: settings.timeouts.requestMs, clock: settings.clock });
        // Lido já na chegada: depois que o socket fecha, o endereço do outro lado deixa de estar disponível.
        this.connectionInfo = { remoteAddress: socket.remoteAddress ?? UNKNOWN_REMOTE_ADDRESS };
    }

    start(): void {
        this.socket.setTimeout(this.settings.timeouts.idleMs);
        this.socket.on("data", this.receiveChunk);
        this.socket.on("timeout", () => this.closeIdleConnection());
        this.socket.on("close", () => this.deadline.stop());
        // Um cliente que vai embora no meio da conversa é comum: só no detalhe do debug.
        this.socket.on("error", (error) => this.logDetail(`Erro no socket do cliente ${this.clientAddress()}: ${error.message}`));
        this.socket.on("end", () => this.logDetail(`O cliente ${this.clientAddress()} encerrou a conexão`));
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
        this.deadline.stop();
        await this.respond(request);
        if (this.socket.writable) {
            await this.respondToNextRequest();
        }
    }

    // A linha de cada requisição sai do registro do tráfego, que já conhece o X-Request-Id: aqui, ele ainda não existe.
    private async respond(request: HttpRequest): Promise<void> {
        const response = await this.handleSafely(request);
        // O cliente pode ter desistido enquanto o handler trabalhava; não há mais a quem responder.
        if (!this.socket.writable) {
            return discardResponse(response);
        }
        if (isProtocolSwitch(response)) {
            return this.switchProtocol(response);
        }
        await this.responseWriter.writeResponse(response, chooseWriteOptions(request));
    }

    // Um erro inesperado no handler vira 500. A requisição já foi lida por inteiro, então o enquadramento
    // da conexão continua íntegro e ela pode seguir aberta. Com o registro do tráfego, quem responde à falha, com o
    // X-Request-Id, é ele: aqui chega só a de um handler sem registro, como o do dashboard.
    private async handleSafely(request: HttpRequest): Promise<HandlerResponse> {
        try {
            return await this.settings.handle(request, this.connectionInfo);
        } catch (error) {
            return this.logAndBuildInternalError(error);
        }
    }

    private logAndBuildInternalError(error: unknown): HttpResponse {
        this.settings.logger.error(`Falha ao atender a requisição de ${this.clientAddress()}`, describeError(error));
        return INTERNAL_ERROR_RESPONSE;
    }

    private async switchProtocol(response: ProtocolSwitch): Promise<void> {
        await this.responseWriter.writeProtocolSwitch(response);
        this.handOver(response);
    }

    // Depois do 101, os bytes da conexão não são mais requisições: a conexão para de lê-los, de contar a ociosidade
    // (um WebSocket pode passar horas quieto, e manter a conexão viva é papel de quem fala o protocolo) e entrega o
    // socket, com o que já tinha chegado, a quem o assume. Tudo na mesma volta do event loop: nenhum byte se perde.
    private handOver(response: ProtocolSwitch): void {
        this.socket.off("data", this.receiveChunk);
        this.socket.setTimeout(NO_TIMEOUT);
        this.deadline.stop();
        response.takeOver(this.socket, this.requestStream.takePendingBytes());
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
        this.logDetail(`Requisição de ${this.clientAddress()} recusada com ${error.status}: ${error.message}`);
        const response = this.settings.refuse(this.describeRefusal(error));
        this.deadline.stop();
        this.responseWriter.writeResponse(response, CLOSE_AFTER_RESPONSE).catch((cause: unknown) => this.abort(cause));
    }

    // Lida antes de parar o prazo, que sabe quanto a requisição esperou. Os bytes recebidos já não servem à conexão,
    // que vai fechar.
    private describeRefusal(error: ProtocolError): Refusal {
        return { error, received: this.requestStream.takePendingBytes(), connection: this.connectionInfo, waitedMs: this.deadline.waitedMs() };
    }

    // Com o cabeçalho já enviado não há como avisar o cliente de uma falha no meio do corpo: resta derrubar
    // a conexão, e o cliente percebe pelo Content-Length que a resposta veio incompleta.
    private abort(error: unknown): void {
        this.settings.logger.warn(`Conexão com ${this.clientAddress()} abortada no meio da resposta`, describeError(error));
        this.socket.destroy();
    }

    // RFC 9112 §9.5: a conexão ociosa pode ser fechada a qualquer momento; só quem já começou a enviar recebe 408.
    // Durante uma resposta, quem está parado é o servidor (o handler trabalhando, um stream de eventos em silêncio),
    // a não ser que o cliente tenha parado de ler.
    private closeIdleConnection(): void {
        if (this.isClientStalled()) {
            this.socket.destroy();
        } else if (this.isBetweenRequests()) {
            this.closeWithoutResponding();
        }
    }

    private closeWithoutResponding(): void {
        if (this.requestStream.hasPendingBytes()) {
            this.rejectAndClose(REQUEST_TIMEOUT);
        } else {
            this.socket.end();
        }
    }

    private isBetweenRequests(): boolean {
        return !this.responding;
    }

    // Ociosa com bytes esperando o cliente ler (writableNeedDrain: o write já pediu para esperar), ou depois do
    // nosso FIN, significa um cliente que parou de ler ou de fechar.
    private isClientStalled(): boolean {
        return this.socket.writableNeedDrain || this.socket.writableEnded;
    }

    private startRequestTimerIfWaiting(): void {
        if (this.requestStream.hasPendingBytes()) {
            this.deadline.startIfStopped(() => this.rejectAndClose(REQUEST_TIMEOUT));
        }
    }

    private logDetail(message: string): void {
        this.settings.logger.debug(message, { client: this.clientAddress() });
    }

    private clientAddress(): string {
        return this.connectionInfo.remoteAddress;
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
