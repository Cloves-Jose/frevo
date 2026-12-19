import type { Locale } from "@frevo/events";
import type net from "node:net";
import { HTTP_VERSION } from "./http/constants.js";
import type { ConnectionInfo, RequestHandler } from "./http/handler.js";
import { HTTP_MESSAGES } from "./http/messages.js";
import { isComplete, PARSE_STATUS, type ProtocolError } from "./http/parse-result.js";
import type { HttpRequest, ParseResult } from "./http/request.js";
import type { Refusal, RefusalHandler } from "./http/refusal.js";
import { RequestDeadline } from "./http/request-deadline.js";
import { RequestStream } from "./http/request-stream.js";
import { buildInternalErrorResponse, discardResponse, isProtocolSwitch, type HandlerResponse, type HttpResponse, type InterimResponse, type ProtocolSwitch } from "./http/response.js";
import { chooseWriteOptions, ClientClosedError, CLOSE_AFTER_RESPONSE, ResponseWriter, type WriteOptions } from "./http/response-writer.js";
import { STATUS_CODE } from "./http/status.js";
import { FREVO_MESSAGES } from "./messages.js";
import type { Clock } from "./shared/clock.js";
import type { LocalizedText } from "./shared/localized-text.js";
import { LOG_LEVEL } from "./shared/log-entry.js";
import { describeError, type Logger } from "./shared/logger.js";
import { optionalField } from "./shared/optional-field.js";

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
// tempo esperar pelo cliente, o maior corpo que ele pode enviar, o relógio que mede a espera e onde escrever o que acontece com ela.
export interface ConnectionSettings {
    handle: RequestHandler;
    refuse: RefusalHandler;
    timeouts: ConnectionTimeouts;
    maxBodyBytes: number;
    clock: Clock;
    logger: Logger;
    // O da resposta a uma falha do handler.
    locale: Locale;
}

// Para o setTimeout de um socket, zero desliga o temporizador de ociosidade.
const NO_TIMEOUT = 0;
// RFC 7239 §6.3: "unknown" identifica quem não se conhece, como um socket que fechou antes de ser atendido.
const UNKNOWN_REMOTE_ADDRESS = "unknown";

const REQUEST_TIMEOUT: ProtocolError = {
    status: STATUS_CODE.REQUEST_TIMEOUT,
    message: HTTP_MESSAGES.requestTimeout,
};

const CONTINUE: InterimResponse = { status: STATUS_CODE.CONTINUE };

type UnansweredResult = Exclude<ParseResult, { kind: typeof PARSE_STATUS.COMPLETE }>;

export class HttpConnection {
    private readonly requestStream: RequestStream;
    private readonly responseWriter: ResponseWriter;
    private readonly connectionInfo: ConnectionInfo;
    private readonly deadline: RequestDeadline;
    private responding = false;
    // O servidor está encerrando: a resposta em andamento é a última.
    private closing = false;
    // Depois de um 101, a conexão é do túnel, que não tem um "entre requisições".
    private handedOver = false;
    // Guardado para que possa ser retirado quando a conexão for entregue a outro protocolo.
    private readonly receiveChunk = (chunk: Buffer): void => this.receive(chunk);
    private readonly sendInterim = (response: InterimResponse): void => this.responseWriter.writeInterimResponse(response);

    constructor(
        private readonly socket: net.Socket,
        private readonly settings: ConnectionSettings,
    ) {
        this.requestStream = new RequestStream(settings.maxBodyBytes);
        this.responseWriter = new ResponseWriter(socket);
        this.deadline = new RequestDeadline({ timeoutMs: settings.timeouts.requestMs, clock: settings.clock });
        // Lido já na chegada: depois que o socket fecha, o endereço do outro lado deixa de estar disponível.
        this.connectionInfo = { remoteAddress: socket.remoteAddress ?? UNKNOWN_REMOTE_ADDRESS, ...optionalField("remotePort", socket.remotePort) };
    }

    start(): void {
        this.socket.setTimeout(this.settings.timeouts.idleMs);
        this.socket.on("data", this.receiveChunk);
        this.socket.on("timeout", () => this.closeIdleConnection());
        this.socket.on("close", () => this.deadline.stop());
        // Um cliente que vai embora no meio da conversa é comum: só no detalhe do debug.
        this.socket.on("error", (error) => this.logDetail(FREVO_MESSAGES.clientSocketError(this.clientAddress(), error.message)));
        this.socket.on("end", () => this.logDetail(FREVO_MESSAGES.clientClosed(this.clientAddress())));
    }

    // RFC 9112 §9.6: fechar no meio de uma resposta a perderia. Sem nada em andamento, a conexão fecha já; com uma
    // requisição chegando ou sendo respondida, depois dela; e um túnel, só quando um dos lados o fechar.
    closeWhenDone(): void {
        this.closing = true;
        if (this.isBetweenRequests() && !this.requestStream.hasPendingBytes()) {
            this.socket.end();
        }
    }

    cut(): void {
        this.socket.destroy();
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
        const connection = this.describeArrival(request);
        this.deadline.stop();
        await this.respond(request, connection);
        await this.continueAfterResponse();
    }

    private async continueAfterResponse(): Promise<void> {
        if (!this.socket.writable || this.handedOver) {
            return;
        }
        if (this.closing) {
            this.socket.end();
            return;
        }
        await this.respondToNextRequest();
    }

    // Lida antes de parar o prazo, que sabe quanto a requisição esperou pelo resto.
    private describeArrival(request: HttpRequest): ConnectionInfo {
        const sendInterim = request.version === HTTP_VERSION.V1_0 ? undefined : this.sendInterim;
        return { ...this.connectionInfo, receiveMs: this.deadline.waitedMs(), ...optionalField("sendInterim", sendInterim) };
    }

    // A linha de cada requisição sai do registro do tráfego, que já conhece o X-Request-Id: aqui, ele ainda não existe.
    private async respond(request: HttpRequest, connection: ConnectionInfo): Promise<void> {
        const response = await this.handleSafely(request, connection);
        // O cliente pode ter desistido enquanto o handler trabalhava; não há mais a quem responder.
        if (!this.socket.writable) {
            return discardResponse(response);
        }
        if (isProtocolSwitch(response)) {
            return this.switchProtocol(response);
        }
        await this.responseWriter.writeResponse(response, this.chooseOptions(request));
    }

    // O "Connection: close" avisa o cliente de não mandar outra requisição por uma conexão que vai fechar.
    private chooseOptions(request: HttpRequest): WriteOptions {
        const options = chooseWriteOptions(request);
        return { ...options, keepAlive: options.keepAlive && !this.closing };
    }

    // Um erro inesperado no handler vira 500. A requisição já foi lida por inteiro, então o enquadramento
    // da conexão continua íntegro e ela pode seguir aberta. Com o registro do tráfego, quem responde à falha, com o
    // X-Request-Id, é ele: aqui chega só a de um handler sem registro, como o do dashboard.
    private async handleSafely(request: HttpRequest, connection: ConnectionInfo): Promise<HandlerResponse> {
        try {
            return await this.settings.handle(request, connection);
        } catch (error) {
            return this.logAndBuildInternalError(error);
        }
    }

    private logAndBuildInternalError(error: unknown): HttpResponse {
        this.settings.logger.error(FREVO_MESSAGES.requestFailed(this.clientAddress()), describeError(error));
        return buildInternalErrorResponse(this.settings.locale);
    }

    private async switchProtocol(response: ProtocolSwitch): Promise<void> {
        await this.responseWriter.writeProtocolSwitch(response);
        this.handOver(response);
    }

    // Depois do 101, os bytes da conexão não são mais requisições: a conexão para de lê-los, de contar a ociosidade
    // (um WebSocket pode passar horas quieto, e manter a conexão viva é papel de quem fala o protocolo) e entrega o
    // socket, com o que já tinha chegado, a quem o assume. Tudo na mesma volta do event loop: nenhum byte se perde.
    private handOver(response: ProtocolSwitch): void {
        this.handedOver = true;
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
        this.askForBodyIfWaited();
    }

    // Aqui, as requisições anteriores já foram respondidas, e a cabeça desta já foi aceita: um corpo grande demais, por
    // exemplo, foi recusado sem ser pedido.
    private askForBodyIfWaited(): void {
        if (this.requestStream.isWaitedForContinue()) {
            this.sendInterim(CONTINUE);
        }
    }

    // Depois de uma rejeição não há fronteira confiável para a próxima requisição (a cabeça é inválida
    // ou o corpo não foi lido), então a conexão é encerrada.
    private rejectAndClose(error: ProtocolError): void {
        this.logDetail(FREVO_MESSAGES.requestRefused(this.clientAddress(), error));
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
    // Quando foi o cliente que saiu (uma aba fechada com SSE aberto), nada deu errado: só no detalhe do debug.
    private abort(error: unknown): void {
        const level = error instanceof ClientClosedError ? LOG_LEVEL.DEBUG : LOG_LEVEL.WARN;
        this.settings.logger[level](FREVO_MESSAGES.responseAborted(this.clientAddress()), describeError(error));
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
        return !this.responding && !this.handedOver;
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

    private logDetail(message: LocalizedText): void {
        this.settings.logger.debug(message, { client: this.clientAddress() });
    }

    private clientAddress(): string {
        return this.connectionInfo.remoteAddress;
    }
}
