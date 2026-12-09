import net from "node:net";
import { parseResponse, type IncomingResponse, type ResponseParseResult } from "../http/incoming-response.js";
import { isComplete, PARSE_STATUS, type IncompleteResult, type ProtocolError } from "../http/parse-result.js";
import { STATUS_CODE } from "../http/status.js";
import { fail, succeed, type Result } from "../shared/result.js";
import { serializeAuthority, type BackendAddress } from "./backend-address.js";

// Dicas para os erros de conexão mais comuns em desenvolvimento; os demais aparecem com a mensagem do sistema.
const CONNECTION_ERROR_HINTS: ReadonlyMap<string, string> = new Map([
    ["ECONNREFUSED", "recusou a conexão. Confira se ele está rodando e ouvindo nessa porta"],
    ["ENOTFOUND", "não foi encontrado. Confira o nome do host"],
    ["ECONNRESET", "derrubou a conexão antes de terminar a resposta"],
]);
const NO_ERROR_CODE = "";

// O que a troca com o backend precisa saber: a quem se conectar e quanto esperar.
export interface ExchangeSettings {
    backend: BackendAddress;
    // Quanto tempo o backend pode ficar sem enviar nada, da conexão até o último byte da resposta.
    timeoutMs: number;
}

// O que vai pela conexão, e o método, de que depende o fim do corpo da resposta (a resposta a HEAD não tem corpo).
export interface BackendRequest {
    method: string;
    bytes: Buffer;
}

// A falha já vem com o status que o proxy deve dar ao cliente, 502 ou 504, e diz se a conexão chegou a abrir:
// se não abriu, nenhum byte da requisição chegou ao backend, e repeti-la em outro backend é seguro.
export interface ExchangeFailure extends ProtocolError {
    connected: boolean;
}

export type ExchangeResult = Result<IncomingResponse, ExchangeFailure>;

type SettleExchange = (result: ExchangeResult) => void;
type DecidedResult = Exclude<ResponseParseResult, IncompleteResult>;

// Uma conexão nova por requisição, encerrada assim que há um desfecho (o reuso de conexões fica para depois).
export function exchangeWithBackend(settings: ExchangeSettings, request: BackendRequest): Promise<ExchangeResult> {
    return new Promise((settle) => new BackendExchange(settings, settle).send(request));
}

class BackendExchange {
    private readonly socket: net.Socket;
    private received = Buffer.alloc(0);
    private connected = false;

    constructor(
        private readonly settings: ExchangeSettings,
        private readonly settle: SettleExchange,
    ) {
        this.socket = net.connect(settings.backend.port, settings.backend.host, () => {
            this.connected = true;
        });
        this.finishOnFailure();
    }

    // Os bytes escritos antes de a conexão se completar ficam no buffer do socket e saem assim que ela abre.
    send(request: BackendRequest): void {
        this.socket.on("data", (chunk: Buffer) => this.finishIfDecided(this.appendAndParse(chunk, request.method)));
        this.socket.on("end", () => this.finishIfDecided(this.parseAfterClose(request.method)));
        this.socket.write(request.bytes);
    }

    // Registrado junto com a conexão, e não no send: desde o connect, toda troca tem um desfecho garantido, e um
    // erro de conexão nunca fica sem ouvinte (o que derrubaria o processo).
    private finishOnFailure(): void {
        this.socket.setTimeout(this.settings.timeoutMs, () => this.finishWithFailure(describeTimeout(this.settings)));
        this.socket.on("error", (error) => this.finishWithFailure(describeConnectionError(error, this.settings.backend)));
        this.socket.on("close", () => this.finishWithFailure(describeUnexpectedClose(this.settings.backend)));
    }

    private appendAndParse(chunk: Buffer, requestMethod: string): ResponseParseResult {
        this.received = Buffer.concat([this.received, chunk]);
        return parseResponse(this.received, { requestMethod, connectionClosed: false });
    }

    private parseAfterClose(requestMethod: string): ResponseParseResult {
        return parseResponse(this.received, { requestMethod, connectionClosed: true });
    }

    private finishIfDecided(result: ResponseParseResult): void {
        if (isDecided(result)) {
            this.finishWithParsed(result);
        }
    }

    private finishWithParsed(result: DecidedResult): void {
        if (isComplete(result)) {
            this.finish(succeed(result.response));
        } else {
            this.finishWithFailure(describeUnreadableResponse(this.settings.backend, result.error));
        }
    }

    private finishWithFailure(error: ProtocolError): void {
        this.finish(fail({ ...error, connected: this.connected }));
    }

    // Uma promessa só se resolve uma vez: os eventos que o socket ainda emitir depois do desfecho
    // (o "close" provocado pelo destroy, por exemplo) não mudam o resultado.
    private finish(result: ExchangeResult): void {
        this.settle(result);
        this.socket.destroy();
    }
}

function isDecided(result: ResponseParseResult): result is DecidedResult {
    return result.kind !== PARSE_STATUS.INCOMPLETE;
}

// O motivo vem do parser como uma frase própria, e cobre tanto a resposta malformada quanto a cortada.
function describeUnreadableResponse(backend: BackendAddress, error: ProtocolError): ProtocolError {
    return describeFailure(backend, `enviou uma resposta que o frevo não conseguiu ler. ${error.message}`);
}

export function describeConnectionError(error: NodeJS.ErrnoException, backend: BackendAddress): ProtocolError {
    return describeFailure(backend, CONNECTION_ERROR_HINTS.get(error.code ?? NO_ERROR_CODE) ?? `falhou: ${error.message}`);
}

// Só acontece se a conexão fechar sem "end" nem "error": garante que a requisição nunca fica sem resposta.
function describeUnexpectedClose(backend: BackendAddress): ProtocolError {
    return describeFailure(backend, "fechou a conexão sem responder");
}

function describeFailure(backend: BackendAddress, problem: string): ProtocolError {
    return { status: STATUS_CODE.BAD_GATEWAY, message: `O backend em ${serializeAuthority(backend)} ${problem}` };
}

// O 504 diz de quem foi a demora: o proxy desistiu de esperar, e o problema está no backend, não no cliente.
function describeTimeout(settings: ExchangeSettings): ProtocolError {
    const backend = serializeAuthority(settings.backend);
    return { status: STATUS_CODE.GATEWAY_TIMEOUT, message: `O backend em ${backend} ficou ${settings.timeoutMs} ms sem responder` };
}
