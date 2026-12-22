import type { ProxyErrorType } from "./proxy-error.js";

// Um campo por par, na ordem em que aparece: o mesmo nome pode se repetir (Set-Cookie), o que um objeto não guardaria.
export type HeaderPair = readonly [name: string, value: string];
export type HeaderList = readonly HeaderPair[];

// Uma troca gera dois eventos: um quando a cabeça da resposta fica pronta, e outro quando a troca termina. Numa
// requisição comum, os dois saem quase juntos; num stream de eventos ou num WebSocket, o primeiro mostra a troca em
// andamento, e o segundo traz os totais.
export const EXCHANGE_PHASE = {
    STARTED: "started",
    FINISHED: "finished",
} as const;

export type ExchangePhase = (typeof EXCHANGE_PHASE)[keyof typeof EXCHANGE_PHASE];

// O corpo com tamanho conhecido é uma resposta comum; sem tamanho, um stream (como um SSE); e o 101, um túnel.
export const EXCHANGE_KIND = {
    HTTP: "http",
    STREAM: "stream",
    WEBSOCKET: "websocket",
} as const;

export type ExchangeKind = (typeof EXCHANGE_KIND)[keyof typeof EXCHANGE_KIND];

// Quem produziu a resposta: o backend (o proxy só a repassou), o próprio proxy (um 502, um 429), as rotas da
// aplicação do frevo, ou a camada de conexão, que recusa a requisição antes de qualquer handler.
export const RESPONSE_ORIGIN = {
    BACKEND: "backend",
    PROXY: "proxy",
    APPLICATION: "application",
    CONNECTION: "connection",
} as const;

export type ResponseOrigin = (typeof RESPONSE_ORIGIN)[keyof typeof RESPONSE_ORIGIN];

// Em qual salto do caminho a falha aconteceu: na conexão do cliente com o frevo, numa decisão do próprio frevo, na
// conversa do frevo com o backend, ou no corpo da resposta, depois de a cabeça já ter saído.
export const FAILED_HOP = {
    CLIENT_FREVO: "client-frevo",
    FREVO: "frevo",
    FREVO_BACKEND: "frevo-backend",
    RESPONSE_BODY: "response-body",
} as const;

export type FailedHop = (typeof FAILED_HOP)[keyof typeof FAILED_HOP];

// As falhas que o vocabulário da RFC 9209 não cobre, por não serem do proxy: uma exceção no handler, por exemplo.
export const FREVO_ERROR = {
    INTERNAL_ERROR: "internal_error",
} as const;

export type FrevoErrorType = (typeof FREVO_ERROR)[keyof typeof FREVO_ERROR];
export type ExchangeErrorType = ProxyErrorType | FrevoErrorType;

// Um código estável, e não um texto: a explicação de cada erro fica com quem o exibe.
export interface ExchangeError {
    type: ExchangeErrorType;
    origin: ResponseOrigin;
    hop: FailedHop;
    status: number;
}

// Como o cliente soube onde o corpo terminava. Sem corpo: 204, 304, a resposta a HEAD e o 101.
export const FRAMING = {
    CONTENT_LENGTH: "content-length",
    CHUNKED: "chunked",
    CLOSE: "close",
    NONE: "none",
} as const;

export type Framing = (typeof FRAMING)[keyof typeof FRAMING];

// Como a troca terminou: inteira; interrompida por uma falha de quem produzia o corpo; ou abandonada pelo cliente,
// que foi embora antes do fim.
export const COMPLETION = {
    COMPLETE: "complete",
    INTERRUPTED: "interrupted",
    ABANDONED: "abandoned",
} as const;

export type Completion = (typeof COMPLETION)[keyof typeof COMPLETION];

// Quem encerrou um túnel: o cliente, ou o lado do backend (que fechou ou caiu, e o frevo encerrou o cliente).
export const TUNNEL_CLOSER = {
    CLIENT: "client",
    BACKEND: "backend",
} as const;

export type TunnelCloser = (typeof TUNNEL_CLOSER)[keyof typeof TUNNEL_CLOSER];

// O desfecho de uma tentativa: o backend respondeu, ou o tipo da falha.
export const ATTEMPT_RESPONDED = "responded";

// Por qual conexão a tentativa foi feita: uma nova; uma que já estava aberta, de uma requisição anterior; ou uma nova no
// lugar de uma reaproveitada, que o backend fechou antes de responder. No último caso, a requisição saiu duas vezes, e o
// backend pode ter visto as duas.
export const CONNECTION_USE = {
    NEW: "new",
    REUSED: "reused",
    REPLACED: "replaced",
} as const;

export type ConnectionUse = (typeof CONNECTION_USE)[keyof typeof CONNECTION_USE];

// Em milissegundos, desde o início da tentativa: quanto a conexão levou para abrir (zero na reaproveitada, que já estava
// aberta) e até quando a requisição terminou de sair. Ausentes quando a conexão não abriu, ou quando a requisição não
// chegou a sair inteira.
export interface Attempt {
    backend: string;
    outcome: typeof ATTEMPT_RESPONDED | ProxyErrorType;
    connection: ConnectionUse;
    connectMs?: number;
    sentMs?: number;
}

// A requisição como o proxy a enviou ao backend: o caminho reescrito, e os campos acrescentados ou removidos.
export interface ForwardedRequest {
    target: string;
    headers: HeaderList;
}

// O que chegou de uma requisição que a conexão recusou sem entendê-la (malformada, grande ou lenta demais): a primeira
// linha como veio, para o painel mostrar o que o cliente tentou, e quantos bytes tinham chegado.
export interface ReceivedRequest {
    firstLine: string;
    bytes: number;
}

export interface RecordedRequest {
    method: string;
    target: string;
    version: string;
    headers: HeaderList;
    bodyBytes: number;
    // Se o frevo guardou a requisição para repeti-la: não guarda um pedido de WebSocket nem um corpo grande.
    replayable: boolean;
    forwarded?: ForwardedRequest;
}

// A cabeça da resposta como chegou do backend, antes de o proxy tirar os campos que só valem para uma conexão e
// acrescentar os seus.
export interface BackendResponseHead {
    status: number;
    reason: string;
    headers: HeaderList;
}

// Os campos são a cabeça como foi ao cliente, com os de enquadramento (Content-Length, Transfer-Encoding) e de conexão
// que a camada HTTP acrescenta. No proxy, quando o backend respondeu, a cabeça dele como chegou.
export interface RecordedResponse {
    status: number;
    reason: string;
    origin: ResponseOrigin;
    headers: HeaderList;
    framing: Framing;
    fromBackend?: BackendResponseHead;
}

// Em milissegundos, a partir do momento em que a requisição terminou de chegar: a conexão com o backend aberta e a
// requisição enviada a ele (os da última tentativa, desde o início dela), a cabeça da resposta pronta e, no evento
// final, o fim da troca. Antes do zero, quanto a requisição levou para chegar, desde o primeiro byte que ficou
// esperando o resto (zero para a que chegou inteira de uma vez). Numa recusa da conexão, a requisição nunca terminou
// de chegar, e a contagem parte do primeiro byte dela: num 408, é quanto o frevo esperou.
export interface ExchangeTimings {
    receiveMs?: number;
    connectMs?: number;
    sentMs?: number;
    firstByteMs: number;
    totalMs?: number;
}

export interface TunnelTotals {
    bytesToBackend: number;
    bytesToClient: number;
    closedBy: TunnelCloser;
}

// Só no evento final.
export interface ExchangeOutcome {
    completion: Completion;
    bodyBytes: number;
    tunnel?: TunnelTotals;
}

// De onde veio a conexão; sem a porta quando o socket já tinha fechado.
export interface ClientAddress {
    address: string;
    port?: number;
}

// As falhas que o chaos simula sobre uma resposta que o backend deu de verdade: um 500 no lugar dela, um 502 como se a
// conexão tivesse caído, ou o corpo cortado no meio. Nas duas primeiras, a cabeça verdadeira continua no fromBackend.
export const SIMULATED_FAULT = {
    ERROR: "error",
    DROP: "drop",
    CUT: "cut",
} as const;

export type SimulatedFault = (typeof SIMULATED_FAULT)[keyof typeof SIMULATED_FAULT];

// O que o frevo provocou de propósito nesta troca (--chaos), para não ser confundido com um problema do backend. A
// latência simulada é a primeira espera da troca, e os tempos da tentativa contam depois dela.
export interface InjectedChaos {
    latencyMs?: number;
    fault?: SimulatedFault;
}

export interface ExchangeEvent {
    // Identifica a troca: os dois eventos dela têm o mesmo. A posição de cada evento no stream é outra, a do SSE.
    id: string;
    // O X-Request-Id enviado ao backend e devolvido ao cliente.
    requestId: string;
    // O id da troca repetida, quando esta é a repetição de outra, pedida pelo painel.
    replayOf?: string;
    phase: ExchangePhase;
    kind: ExchangeKind;
    // ISO 8601, pelo relógio de parede.
    startedAt: string;
    client: ClientAddress;
    // Ausente na recusa da conexão, que não chegou a entender a requisição: no lugar dela, o que foi recebido.
    request?: RecordedRequest;
    received?: ReceivedRequest;
    // O backend que respondeu, quando houve um.
    backend?: string;
    attempts: readonly Attempt[];
    response: RecordedResponse;
    timings: ExchangeTimings;
    error?: ExchangeError;
    // Ausente quando o chaos está desligado.
    chaos?: InjectedChaos;
    outcome?: ExchangeOutcome;
}

// Uma troca com uma falha que o frevo detectou: sempre com o tipo, a origem, o salto e o status.
export type FailedExchange = ExchangeEvent & { error: ExchangeError };
