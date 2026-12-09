import net from "node:net";
import type { Readable } from "node:stream";
import { chooseResponseBodyDecoder, parseResponseHead, type ResponseHead } from "../http/incoming-response.js";
import { isComplete, PARSE_STATUS, type CompletePart, type PartResult } from "../http/parse-result.js";
import { fail, succeed, type Result } from "../shared/result.js";
import type { BackendAddress } from "./backend-address.js";
import { BackendBodyStream } from "./backend-body.js";
import {
    describeConnectionError,
    describeConnectTimeout,
    describeResponseTimeout,
    describeTruncatedResponse,
    describeUnexpectedClose,
    describeUnreadableResponse,
    type BackendFailure,
} from "./backend-failure.js";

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

// O que a troca com o backend precisa saber: a quem se conectar e quanto esperar.
export interface ExchangeSettings {
    backend: BackendAddress;
    timeouts: BackendTimeouts;
}

// O que vai pela conexão, e o método, de que depende o fim do corpo da resposta (a resposta a HEAD não tem corpo).
export interface BackendRequest {
    method: string;
    bytes: Buffer;
}

// A resposta assim que a cabeça chega: o corpo vem depois, pelo stream, conforme o backend o envia.
export interface IncomingResponse {
    head: ResponseHead;
    body: Readable;
}

// A falha diz se a conexão chegou a abrir: se não abriu, nenhum byte da requisição chegou ao backend, e repeti-la
// em outro backend é seguro.
export interface ExchangeFailure extends BackendFailure {
    connected: boolean;
}

export type ExchangeResult = Result<IncomingResponse, ExchangeFailure>;

// Quem recebe os eventos da conexão muda quando a cabeça da resposta chega: antes, a própria troca, que decide o
// desfecho; depois, o stream do corpo.
interface ConnectionListener {
    receive(received: Buffer): void;
    receiveEnd(): void;
    receiveFailure(failure: BackendFailure): void;
}

// Para o setTimeout de um socket, zero desliga o prazo.
const NO_TIMEOUT = 0;

// Uma conexão nova por requisição, encerrada quando o corpo da resposta termina (o reuso de conexões fica para depois).
export function exchangeWithBackend(settings: ExchangeSettings, request: BackendRequest): Promise<ExchangeResult> {
    return new BackendExchange(settings, request).outcome.promise;
}

class BackendExchange implements ConnectionListener {
    readonly outcome = Promise.withResolvers<ExchangeResult>();
    private readonly socket: net.Socket;
    private received = Buffer.alloc(0);
    private connected = false;
    private listener: ConnectionListener = this;

    // Os bytes escritos antes de a conexão se completar ficam no buffer do socket e saem assim que ela abre.
    constructor(
        private readonly settings: ExchangeSettings,
        private readonly request: BackendRequest,
    ) {
        this.socket = net.connect(settings.backend.port, settings.backend.host, () => this.startWaitingForResponse());
        this.socket.setTimeout(settings.timeouts.connectMs);
        this.forwardConnectionEvents();
        this.socket.write(request.bytes);
    }

    receive(received: Buffer): void {
        this.received = Buffer.concat([this.received, received]);
        this.continueWith(parseResponseHead(this.received));
    }

    // Antes da cabeça inteira, qualquer fechamento corta a resposta.
    receiveEnd(): void {
        this.receiveFailure(describeTruncatedResponse(this.settings.backend));
    }

    // Uma promessa só se resolve uma vez: os eventos que o socket ainda emitir depois do desfecho
    // (o "close" provocado pelo destroy, por exemplo) não mudam o resultado.
    receiveFailure(failure: BackendFailure): void {
        this.outcome.resolve(fail({ ...failure, connected: this.connected }));
        this.socket.destroy();
    }

    // Registrados junto com a conexão: desde o connect, toda troca tem um desfecho garantido, e um erro de conexão
    // nunca fica sem ouvinte (o que derrubaria o processo).
    private forwardConnectionEvents(): void {
        const { backend } = this.settings;
        this.socket.on("data", (chunk: Buffer) => this.listener.receive(chunk));
        this.socket.on("end", () => this.listener.receiveEnd());
        this.socket.on("timeout", () => this.listener.receiveFailure(this.describeTimeout()));
        this.socket.on("error", (error) => this.listener.receiveFailure(describeConnectionError(error, backend)));
        this.socket.on("close", () => this.listener.receiveFailure(describeUnexpectedClose(backend)));
    }

    // Com a conexão aberta, o prazo do socket deixa de ser o do handshake e passa a ser o da resposta.
    private startWaitingForResponse(): void {
        this.connected = true;
        this.socket.setTimeout(this.settings.timeouts.responseMs);
    }

    private continueWith(head: PartResult<ResponseHead>): void {
        if (isComplete(head)) {
            return this.startRelayingBody(head);
        }
        if (head.kind === PARSE_STATUS.INVALID) {
            this.receiveFailure(describeUnreadableResponse(this.settings.backend, head.error));
        }
    }

    // A partir daqui, o backend não tem mais prazo, e os bytes que chegarem são do corpo, inclusive os que vieram
    // no mesmo pacote que o fim da cabeça.
    private startRelayingBody(head: CompletePart<ResponseHead>): void {
        const decoder = chooseResponseBodyDecoder(head.value, this.request.method);
        if (!decoder.ok) {
            return this.receiveFailure(describeUnreadableResponse(this.settings.backend, decoder.error));
        }

        this.socket.setTimeout(NO_TIMEOUT);
        const body = new BackendBodyStream({ socket: this.socket, backend: this.settings.backend }, decoder.value);
        this.listener = body;
        this.outcome.resolve(succeed({ head: head.value, body }));
        body.receive(this.received.subarray(head.size));
    }

    // O mesmo evento "timeout" serve aos dois prazos: o que já aconteceu com a conexão diz qual deles acabou.
    private describeTimeout(): BackendFailure {
        const { backend, timeouts } = this.settings;
        return this.connected ? describeResponseTimeout(backend, timeouts.responseMs) : describeConnectTimeout(backend, timeouts.connectMs);
    }
}
