import net from "node:net";
import { isTruncation, parseResponse, type IncomingResponse, type ResponseParseResult } from "../http/incoming-response.js";
import { isComplete, PARSE_STATUS, type IncompleteResult, type ProtocolError } from "../http/parse-result.js";
import { STATUS_CODE } from "../http/status.js";
import { fail, succeed, type Result } from "../shared/result.js";
import { serializeAuthority, type BackendAddress } from "./backend-address.js";
import { PROXY_ERROR, type GatewayError, type ProxyErrorType } from "./proxy-status.js";

// O que deu errado com o backend: a frase para quem lê o corpo e o tipo de erro da RFC 9209 para as ferramentas.
interface BackendProblem {
    problem: string;
    error: ProxyErrorType;
}

// Dicas para os erros de conexão mais comuns em desenvolvimento; os demais aparecem com a mensagem do sistema.
const CONNECTION_PROBLEMS: ReadonlyMap<string, BackendProblem> = new Map([
    ["ECONNREFUSED", { problem: "recusou a conexão. Confira se ele está rodando e ouvindo nessa porta", error: PROXY_ERROR.CONNECTION_REFUSED }],
    ["ENOTFOUND", { problem: "não foi encontrado. Confira o nome do host", error: PROXY_ERROR.DNS_ERROR }],
    ["ECONNRESET", { problem: "derrubou a conexão antes de terminar a resposta", error: PROXY_ERROR.CONNECTION_TERMINATED }],
]);
const NO_ERROR_CODE = "";
// Os limites de tamanho têm tipo próprio na RFC 9209, e o parser os sinaliza pelo status; o resto é erro de protocolo.
const PARSE_FAILURE_ERRORS: ReadonlyMap<number, ProxyErrorType> = new Map([
    [STATUS_CODE.CONTENT_TOO_LARGE, PROXY_ERROR.HTTP_RESPONSE_BODY_SIZE],
    [STATUS_CODE.REQUEST_HEADER_FIELDS_TOO_LARGE, PROXY_ERROR.HTTP_RESPONSE_HEADER_SECTION_SIZE],
]);
// Dois prazos, porque são duas esperas diferentes: a conexão que não abre é um backend inalcançável, e a requisição
// pode ir para outro; a resposta que não chega é um backend lento, que talvez já esteja processando a requisição.
export interface BackendTimeouts {
    // Quanto esperar o handshake. Curto: na máquina local, uma conexão abre em milissegundos ou não abre.
    connectMs: number;
    // Quanto tempo o backend pode ficar sem enviar nada, da conexão aberta até o último byte da resposta.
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

// A falha já vem com o status que o proxy deve dar ao cliente, 502 ou 504, e o seu Proxy-Status, e diz se a conexão
// chegou a abrir: se não abriu, nenhum byte da requisição chegou ao backend, e repeti-la em outro backend é seguro.
export interface ExchangeFailure extends GatewayError {
    nextHop: BackendAddress;
    connected: boolean;
}

export type ExchangeResult = Result<IncomingResponse, ExchangeFailure>;

type SettleExchange = (result: ExchangeResult) => void;
// Toda falha da troca envolve o backend com que o frevo tentou falar.
type BackendFailure = Omit<ExchangeFailure, "connected">;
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
        this.socket = net.connect(settings.backend.port, settings.backend.host, () => this.startWaitingForResponse());
        this.socket.setTimeout(settings.timeouts.connectMs);
        this.finishOnFailure();
    }

    // Os bytes escritos antes de a conexão se completar ficam no buffer do socket e saem assim que ela abre.
    send(request: BackendRequest): void {
        this.socket.on("data", (chunk: Buffer) => this.finishIfDecided(this.appendAndParse(chunk, request.method)));
        this.socket.on("end", () => this.finishIfDecided(this.parseAfterClose(request.method)));
        this.socket.write(request.bytes);
    }

    // Com a conexão aberta, o prazo do socket deixa de ser o do handshake e passa a ser o da resposta.
    private startWaitingForResponse(): void {
        this.connected = true;
        this.socket.setTimeout(this.settings.timeouts.responseMs);
    }

    // Registrado junto com a conexão, e não no send: desde o connect, toda troca tem um desfecho garantido, e um
    // erro de conexão nunca fica sem ouvinte (o que derrubaria o processo).
    private finishOnFailure(): void {
        this.socket.on("timeout", () => this.finishWithFailure(this.describeTimeout()));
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

    // O mesmo evento "timeout" serve aos dois prazos: o que já aconteceu com a conexão diz qual deles acabou.
    private describeTimeout(): BackendFailure {
        const { backend, timeouts } = this.settings;
        return this.connected ? describeResponseTimeout(backend, timeouts.responseMs) : describeConnectTimeout(backend, timeouts.connectMs);
    }

    private finishWithFailure(error: BackendFailure): void {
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
function describeUnreadableResponse(backend: BackendAddress, error: ProtocolError): BackendFailure {
    const problem = `enviou uma resposta que o frevo não conseguiu ler. ${error.message}`;
    return describeFailure(backend, { problem, error: classifyParseFailure(error) });
}

function classifyParseFailure(error: ProtocolError): ProxyErrorType {
    if (isTruncation(error)) {
        return PROXY_ERROR.HTTP_RESPONSE_INCOMPLETE;
    }

    return PARSE_FAILURE_ERRORS.get(error.status) ?? PROXY_ERROR.HTTP_PROTOCOL_ERROR;
}

export function describeConnectionError(error: NodeJS.ErrnoException, backend: BackendAddress): BackendFailure {
    const known = CONNECTION_PROBLEMS.get(error.code ?? NO_ERROR_CODE);
    return describeFailure(backend, known ?? { problem: `falhou: ${error.message}`, error: PROXY_ERROR.DESTINATION_UNAVAILABLE });
}

// Só acontece se a conexão fechar sem "end" nem "error": garante que a requisição nunca fica sem resposta.
function describeUnexpectedClose(backend: BackendAddress): BackendFailure {
    return describeFailure(backend, { problem: "fechou a conexão sem responder", error: PROXY_ERROR.CONNECTION_TERMINATED });
}

function describeFailure(backend: BackendAddress, { problem, error }: BackendProblem): BackendFailure {
    return { status: STATUS_CODE.BAD_GATEWAY, message: `O backend em ${serializeAuthority(backend)} ${problem}`, error, nextHop: backend };
}

// O 504 diz de quem foi a demora: o proxy desistiu de esperar, e o problema está no backend, não no cliente.
function describeResponseTimeout(backend: BackendAddress, timeoutMs: number): BackendFailure {
    const message = `O backend em ${serializeAuthority(backend)} ficou ${timeoutMs} ms sem responder`;
    return { status: STATUS_CODE.GATEWAY_TIMEOUT, message, error: PROXY_ERROR.HTTP_RESPONSE_TIMEOUT, nextHop: backend };
}

// Sem a conexão aberta, nada foi enviado: o backend sai do rodízio, e a requisição vai para outro.
export function describeConnectTimeout(backend: BackendAddress, timeoutMs: number): BackendFailure {
    const message = `O backend em ${serializeAuthority(backend)} não aceitou a conexão em ${timeoutMs} ms`;
    return { status: STATUS_CODE.GATEWAY_TIMEOUT, message, error: PROXY_ERROR.CONNECTION_TIMEOUT, nextHop: backend };
}