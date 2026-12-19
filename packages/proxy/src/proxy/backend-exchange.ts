import { CONNECTION_USE, type Attempt, type ConnectionUse } from "@frevo/events";
import type net from "node:net";
import type { Readable } from "node:stream";
import { chooseResponseBodyDecoder, isInterim, parseResponseHead, type ResponseHead } from "../http/incoming-response.js";
import { isComplete, PARSE_STATUS, type CompletePart, type PartResult } from "../http/parse-result.js";
import { STATUS_CODE } from "../http/status.js";
import { offersWebSocket } from "../http/upgrade.js";
import { MONOTONIC_CLOCK } from "../shared/clock.js";
import { optionalField } from "../shared/optional-field.js";
import { fail, succeed, type Result } from "../shared/result.js";
import type { BackendAddress } from "./backend-address.js";
import { BackendBodyStream } from "./backend-body.js";
import {
    describeConnectTimeout,
    describeResponseTimeout,
    describeTruncatedResponse,
    describeUnreadableResponse,
    type BackendFailure,
} from "./backend-failure.js";
import type { ConnectionPool } from "./connection-pool.js";
import type { ConnectionListener, PersistentConnection } from "./persistent-connection.js";

// Dois prazos, porque são duas esperas diferentes: a conexão que não abre é um backend inalcançável, e a requisição
// pode ir para outro; a resposta que não chega é um backend lento, que talvez já esteja processando a requisição.
export interface BackendTimeouts {
    // Quanto esperar o handshake. Curto: na máquina local, uma conexão abre em milissegundos ou não abre.
    connectMs: number;
    // Quanto tempo o backend pode ficar sem enviar nada, da conexão aberta até o fim da cabeça da resposta. O corpo
    // não tem prazo: um stream de eventos (SSE) pode passar minutos em silêncio sem que nada esteja errado.
    responseMs: number;
}

// O prazo de resposta é o padrão de proxies conhecidos: folgado para um backend em desenvolvimento, que pode estar
// recompilando, e curto o bastante para o cliente não ficar preso a um backend travado.
export const DEFAULT_BACKEND_TIMEOUTS: BackendTimeouts = { connectMs: 5_000, responseMs: 30_000 };

// O que a troca com o backend precisa saber: a quem se conectar, de onde tirar uma conexão já aberta, quanto esperar e
// a quem entregar as respostas provisórias (1xx) que vierem antes da final.
export interface ExchangeSettings {
    backend: BackendAddress;
    connections: ConnectionPool;
    timeouts: BackendTimeouts;
    relayInterim: (head: ResponseHead) => void;
}

// O que vai pela conexão; o método, de que depende o fim do corpo da resposta (a resposta a HEAD não tem corpo); e se
// a requisição pediu um WebSocket, o único caso em que um 101 é aceito.
export interface BackendRequest {
    method: string;
    bytes: Buffer;
    upgradesToWebSocket: boolean;
}

export const RESPONSE_KIND = {
    WITH_BODY: "with-body",
    SWITCHED: "switched",
} as const;

// Por qual conexão a requisição foi e, desde o início da tentativa, quando ela abriu e quando a requisição terminou de
// sair (entregue ao kernel, e não lida pelo backend). Os tempos ficam ausentes enquanto não aconteceram.
export type AttemptProgress = Pick<Attempt, "connection" | "connectMs" | "sentMs">;

// A resposta assim que a cabeça chega. Até a troca terminar, o backend continua ocupado com esta requisição: um
// corpo longo (SSE) ou um túnel podem durar muito mais que a cabeça.
interface ResponseStart {
    head: ResponseHead;
    finished: Promise<void>;
    progress: AttemptProgress;
}

// O corpo vem depois, pelo stream, conforme o backend o envia.
export interface ResponseWithBody extends ResponseStart {
    kind: typeof RESPONSE_KIND.WITH_BODY;
    body: Readable;
}

// O backend aceitou a troca de protocolo (101): a conexão com ele deixa de ser HTTP e é entregue, pausada, com os
// bytes que vieram depois da cabeça.
export interface SwitchedConnection extends ResponseStart {
    kind: typeof RESPONSE_KIND.SWITCHED;
    socket: net.Socket;
    received: Buffer;
}

export type IncomingResponse = ResponseWithBody | SwitchedConnection;

// A falha diz se a conexão chegou a abrir: se não abriu, nenhum byte da requisição chegou ao backend, e repeti-la
// em outro backend é seguro.
export interface ExchangeFailure extends BackendFailure {
    connected: boolean;
    // Uma conexão reaproveitada que fechou sem nenhum byte de resposta: o mais provável é que o backend já a estivesse
    // fechando, por ociosidade, e nem tenha lido a requisição.
    stale: boolean;
    progress: AttemptProgress;
}

export type ExchangeResult = Result<IncomingResponse, ExchangeFailure>;

const ALREADY_OPEN_MS = 0;

// Uma requisição e a conexão por onde ela vai. O início é o da tentativa: na que troca uma conexão que já não servia, o
// tempo perdido com a primeira também conta.
export interface BackendCall {
    request: BackendRequest;
    connection: PersistentConnection;
    use: ConnectionUse;
    startedMs: number;
}

export function exchangeOver(call: BackendCall, settings: ExchangeSettings): Promise<ExchangeResult> {
    return new BackendExchange(call, settings).outcome.promise;
}

class BackendExchange implements ConnectionListener {
    readonly outcome = Promise.withResolvers<ExchangeResult>();
    private readonly request: BackendRequest;
    private readonly connection: PersistentConnection;
    private received = Buffer.alloc(0);
    private answered = false;
    private connectMs: number | undefined;
    private sentMs: number | undefined;

    // Os bytes escritos antes de a conexão se completar ficam no buffer do socket e saem assim que ela abre. O
    // callback do write só vem depois que eles saíram, ou com o erro que os impediu (e aí o evento "error" decide).
    constructor(
        private readonly call: BackendCall,
        private readonly settings: ExchangeSettings,
    ) {
        this.request = call.request;
        this.connection = call.connection;
        this.connection.deliverTo(this);
        this.startWaiting();
        this.connection.socket.write(this.request.bytes, (error) => this.markSentUnless(error));
    }

    receive(received: Buffer): void {
        this.answered = true;
        this.received = Buffer.concat([this.received, received]);
        this.continueWith(this.readFinalHead());
    }

    // Um laço, e não uma chamada por resposta: um pacote cheio de 1xx estouraria a pilha.
    private readFinalHead(): PartResult<ResponseHead> {
        let head = parseResponseHead(this.received);
        while (isComplete(head) && isInterim(head.value)) {
            this.settings.relayInterim(head.value);
            this.received = this.received.subarray(head.size);
            head = parseResponseHead(this.received);
        }
        return head;
    }

    // Antes da cabeça inteira, qualquer fechamento corta a resposta.
    receiveEnd(): void {
        this.receiveFailure(describeTruncatedResponse(this.settings.backend));
    }

    // Uma promessa só se resolve uma vez: os eventos que o socket ainda emitir depois do desfecho
    // (o "close" provocado pelo destroy, por exemplo) não mudam o resultado.
    receiveFailure(failure: BackendFailure): void {
        this.failWith(failure, { stale: this.isReused() && !this.answered });
    }

    // Um prazo vencido não é uma conexão que já não servia: o backend pode estar processando a requisição.
    private receiveTimeout(failure: BackendFailure): void {
        this.failWith(failure, { stale: false });
    }

    private failWith(failure: BackendFailure, { stale }: Pick<ExchangeFailure, "stale">): void {
        this.outcome.resolve(fail({ ...failure, stale, connected: this.connection.isOpen, progress: this.describeProgress() }));
        this.connection.close();
    }

    private startWaiting(): void {
        if (this.isReused()) {
            return this.startWaitingForResponse(ALREADY_OPEN_MS);
        }
        this.startWaitingForConnection();
    }

    private isReused(): boolean {
        return this.call.use === CONNECTION_USE.REUSED;
    }

    private startWaitingForConnection(): void {
        const { backend, timeouts } = this.settings;
        this.connection.expireAfter(timeouts.connectMs, () => this.receiveTimeout(describeConnectTimeout(backend, timeouts.connectMs)));
        this.connection.socket.once("connect", () => this.startWaitingForResponse(this.elapsedMs()));
    }

    private markSentUnless(error: Error | null | undefined): void {
        if (error) {
            return;
        }
        this.sentMs = this.elapsedMs();
    }

    private describeProgress(): AttemptProgress {
        return { connection: this.call.use, ...optionalField("connectMs", this.connectMs), ...optionalField("sentMs", this.sentMs) };
    }

    private elapsedMs(): number {
        return MONOTONIC_CLOCK() - this.call.startedMs;
    }

    // Com a conexão aberta, o prazo do socket deixa de ser o do handshake e passa a ser o da resposta.
    private startWaitingForResponse(connectMs: number): void {
        const { backend, timeouts } = this.settings;
        this.connectMs = connectMs;
        this.connection.expireAfter(timeouts.responseMs, () => this.receiveTimeout(describeResponseTimeout(backend, timeouts.responseMs)));
    }

    private continueWith(head: PartResult<ResponseHead>): void {
        if (isComplete(head)) {
            return this.continueAfterHead(head);
        }
        if (head.kind === PARSE_STATUS.INVALID) {
            this.receiveFailure(describeUnreadableResponse(this.settings.backend, head.error));
        }
    }

    private continueAfterHead(head: CompletePart<ResponseHead>): void {
        if (this.isAcceptedSwitch(head.value)) {
            return this.handOverConnection(head);
        }
        this.startRelayingBody(head);
    }

    // RFC 9110 §15.2.2: o servidor só troca de protocolo a pedido. Um 101 que ninguém pediu, ou para outro protocolo,
    // segue para a escolha do corpo, que recusa as respostas 1xx.
    private isAcceptedSwitch(head: ResponseHead): boolean {
        return this.request.upgradesToWebSocket && head.status === STATUS_CODE.SWITCHING_PROTOCOLS && offersWebSocket(head.headers);
    }

    // Sem prazo, porque um WebSocket pode passar horas quieto, e pausada até o túnel abrir: os frames que chegarem
    // antes esperam no socket, em vez de se perderem.
    private handOverConnection(head: CompletePart<ResponseHead>): void {
        const { socket } = this.connection;
        this.connection.neverExpire();
        this.connection.detach();
        socket.pause();
        const received = this.received.subarray(head.size);
        const switched = { kind: RESPONSE_KIND.SWITCHED, head: head.value, socket, received };
        this.outcome.resolve(succeed({ ...switched, finished: closeOf(socket), progress: this.describeProgress() }));
    }

    // A partir daqui, o backend não tem mais prazo, e os bytes que chegarem são do corpo, inclusive os que vieram
    // no mesmo pacote que o fim da cabeça.
    private startRelayingBody(head: CompletePart<ResponseHead>): void {
        const decoder = chooseResponseBodyDecoder(head.value, this.request.method);
        if (!decoder.ok) {
            return this.receiveFailure(describeUnreadableResponse(this.settings.backend, decoder.error));
        }

        this.connection.neverExpire();
        const body = new BackendBodyStream({ connection: this.connection, recycle: () => this.recycleAfter(head.value) }, decoder.value);
        this.connection.deliverTo(body);
        this.outcome.resolve(succeed({ kind: RESPONSE_KIND.WITH_BODY, head: head.value, body, finished: closeOf(body), progress: this.describeProgress() }));
        body.receive(this.received.subarray(head.size));
    }

    // Um backend pode responder antes de receber a requisição inteira (um 413, por exemplo). Com o resto dela ainda na fila,
    // a próxima teria de esperar que um backend que talvez não leia mais nada o lesse.
    private recycleAfter(head: ResponseHead): void {
        if (this.sentMs === undefined || this.request.upgradesToWebSocket) {
            return this.connection.close();
        }
        this.settings.connections.keepAfter(head, this.connection);
    }
}

// Fecham juntos o túnel, quando a conexão com o backend fecha, e o corpo, quando termina de ser lido ou é descartado.
function closeOf(stream: Readable): Promise<void> {
    return new Promise((resolve) => stream.once("close", () => resolve()));
}
