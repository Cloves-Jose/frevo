import { PROXY_ERROR, type Attempt, type Locale } from "@frevo/events";
import type { Readable } from "node:stream";
import { HEADER, LF } from "../http/constants.js";
import { groupFields, type FieldValue } from "../http/fields.js";
import { scopeLoggerTo, type ConnectionInfo, type ExplanationOutput, type RequestHandler } from "../http/handler.js";
import { selectEndToEndFields } from "../http/hop-by-hop.js";
import { findDeclaredLength, type ResponseHead } from "../http/incoming-response.js";
import { serializeRequest, type OutgoingRequest } from "../http/outgoing-request.js";
import type { HandlerResponse, HttpResponse, OpenEndedBody, ProtocolSwitch, ResponseReport, StreamedBody } from "../http/response.js";
import { STATUS_CODE } from "../http/status.js";
import { offersWebSocket, WEBSOCKET_PROTOCOL } from "../http/upgrade.js";
import type { LocalizedText } from "../shared/localized-text.js";
import type { Logger } from "../shared/logger.js";
import { fail, succeed, type Failure, type Result } from "../shared/result.js";
import { serializeAuthority, type BackendAddress } from "./backend-address.js";
import {
    RESPONSE_KIND,
    type BackendRequest,
    type BackendTimeouts,
    type ExchangeFailure,
    type ExchangeResult,
    type IncomingResponse,
    type ResponseWithBody,
    type SwitchedConnection,
} from "./backend-exchange.js";
import { blamesBackend } from "./backend-failure.js";
import type { BackendHealth } from "./backend-health.js";
import { exchangeWithBackend } from "./connection-choice.js";
import type { ConnectionPool } from "./connection-pool.js";
import { buildForwardedRequest } from "./forwarded-request.js";
import { describeAttempt, reportGatewayError, reportRelayed, type ForwardingHistory } from "./forwarding-report.js";
import type { BackendLease } from "./in-flight-requests.js";
import type { LoadBalancer } from "./load-balancer.js";
import { PROXY_MESSAGES } from "./messages.js";
import type { PathRewrite } from "./path-rewrite.js";
import { openTunnel } from "./tunnel.js";
import {
    appendProxyStatus,
    serializeGeneratedStatus,
    serializeRelayedStatus,
    type GatewayError,
    type GeneratedStatus,
} from "./proxy-status.js";

export interface ProxySettings {
    balancer: LoadBalancer;
    // A mesma saúde que o balanceador consulta: o handler a atualiza quando um backend não aceita a conexão.
    health: BackendHealth;
    connections: ConnectionPool;
    timeouts: BackendTimeouts;
    rewritePath: PathRewrite;
    logger: Logger;
    // O das explicações no corpo das respostas que o próprio proxy gera.
    locale: Locale;
}

// A requisição de saída depende do backend escolhido (o Host, para um cliente HTTP/1.0 que não o enviou).
type PrepareRequest = (backend: BackendAddress) => OutgoingRequest;
// O que muda de uma requisição para outra: como prepará-la para um backend e como enviar a quem a fez uma resposta
// provisória (1xx).
interface ForwardedExchange {
    prepare: PrepareRequest;
    relayInterim: (head: ResponseHead) => void;
}
type ForwardResult = Result<BackendResponse, GatewayError>;

// A resposta e o backend que a deu: com vários backends, o Proxy-Status diz qual deles respondeu.
interface BackendResponse {
    incoming: IncomingResponse;
    backend: BackendAddress;
}

type RelayedHeaders = ReadonlyMap<string, FieldValue>;

// Sem nenhuma tentativa que tenha falhado nesta requisição, o 503 diz só que não há backend disponível.
const NO_FAILED_ATTEMPT: GeneratedStatus = { error: PROXY_ERROR.DESTINATION_UNAVAILABLE };

// Para a conexão do cliente, o proxy é um handler como outro qualquer: recebe a requisição e devolve uma resposta.
export function createProxyHandler(settings: ProxySettings): RequestHandler {
    return async (request, client) => {
        const { reusesConnections } = settings.connections;
        const prepare: PrepareRequest = (backend) => settings.rewritePath(buildForwardedRequest(request, { client, backend, reusesConnections }));
        const forwarding = new Forwarding(settings, { prepare, relayInterim: createInterimRelay(client) });
        const result = await forwarding.toAvailableBackend(NO_FAILED_ATTEMPT);
        return { ...respondFromBackend(result, { logger: scopeLoggerTo(request, settings.logger), locale: settings.locale }), report: forwarding.describe(result) };
    };
}

// RFC 9110 §15.2: o proxy repassa as respostas provisórias, como o 103 Early Hints. O 100 fica: ele responde a um Expect,
// que é atendido pela conexão com o cliente e não chega ao backend.
function createInterimRelay(client: ConnectionInfo): (head: ResponseHead) => void {
    return (head) => {
        if (head.status !== STATUS_CODE.CONTINUE) {
            client.sendInterim?.({ status: head.status, reason: head.reason, headers: selectEndToEndFields(groupFields(head.fields)) });
        }
    };
}

// As tentativas de encaminhar uma requisição. Um backend que nem aceitou a conexão sai do rodízio, e a requisição vai
// para o próximo de pé. As tentativas terminam porque cada uma tira um backend do rodízio: sem nenhum de pé, o
// balanceador explica, e o proxy responde 503 com o motivo da última falha.
class Forwarding {
    private readonly attempts: Attempt[] = [];
    private lastSent: OutgoingRequest | undefined;

    constructor(
        private readonly settings: ProxySettings,
        private readonly exchange: ForwardedExchange,
    ) {}

    async toAvailableBackend(lastFailure: GeneratedStatus): Promise<ForwardResult> {
        const lease = this.settings.balancer.acquire();
        return lease.ok ? this.toBackend(lease.value) : fail(describeNoBackendAvailable(lease.error, lastFailure));
    }

    private async toBackend(lease: BackendLease): Promise<ForwardResult> {
        const exchange = await holdingBackend(lease, (backend) => this.exchangeWith(backend));
        this.attempts.push(describeAttempt(lease.backend, exchange));
        if (isUnreachable(exchange)) {
            return this.retryWithout(exchange.error);
        }

        return exchange.ok ? succeed({ incoming: exchange.value, backend: lease.backend }) : exchange;
    }

    // O relato para o registro do tráfego: quem respondeu, ou o erro, depois de todas as tentativas.
    describe(result: ForwardResult): ResponseReport {
        const history: ForwardingHistory = { attempts: this.attempts, lastSent: this.lastSent };
        return result.ok ? reportRelayed(history, result.value) : reportGatewayError(history, result.error);
    }

    private exchangeWith(backend: BackendAddress): Promise<ExchangeResult> {
        this.lastSent = this.exchange.prepare(backend);
        const { connections, timeouts } = this.settings;
        const { relayInterim } = this.exchange;
        return exchangeWithBackend({ backend, connections, timeouts, relayInterim }, prepareBackendRequest(this.lastSent));
    }

    private retryWithout(failure: ExchangeFailure): Promise<ForwardResult> {
        this.settings.health.markDown(failure.nextHop, failure);
        return this.toAvailableBackend({ error: failure.error, nextHop: failure.nextHop });
    }
}

// O backend volta ao balanceador em qualquer desfecho. Na falha (502, 504 ou uma exceção inesperada), logo; na
// resposta, só quando o corpo termina de passar ou o túnel fecha, porque um SSE ou um WebSocket ainda o ocupam.
async function holdingBackend(lease: BackendLease, exchange: (backend: BackendAddress) => Promise<ExchangeResult>): Promise<ExchangeResult> {
    try {
        return releaseAfterExchange(await exchange(lease.backend), lease);
    } catch (error) {
        lease.release();
        throw error;
    }
}

function releaseAfterExchange(exchange: ExchangeResult, lease: BackendLease): ExchangeResult {
    if (exchange.ok) {
        void exchange.value.finished.then(() => lease.release());
    } else {
        lease.release();
    }
    return exchange;
}

// Timeout e resposta inválida não entram aqui: com a conexão aberta, o backend pode ter processado a requisição. Nem a
// falha do próprio frevo, que se repetiria com qualquer backend.
function isUnreachable(exchange: ExchangeResult): exchange is Failure<ExchangeFailure> {
    return !exchange.ok && !exchange.error.connected && blamesBackend(exchange.error);
}

function describeNoBackendAvailable(outage: LocalizedText, lastFailure: GeneratedStatus): GatewayError {
    return { ...lastFailure, status: STATUS_CODE.SERVICE_UNAVAILABLE, message: outage };
}

// O Upgrade só chega à requisição de saída quando o cliente pediu um WebSocket, e só então um 101 é esperado.
function prepareBackendRequest(request: OutgoingRequest): BackendRequest {
    return { method: request.method, bytes: serializeRequest(request), upgradesToWebSocket: offersWebSocket(request.headers) };
}

function respondFromBackend(result: ForwardResult, output: ExplanationOutput): HandlerResponse {
    return result.ok ? relay(result.value) : logAndBuildGatewayError(result.error, output);
}

// A resposta chega ao cliente com o status, a reason phrase e os campos de ponta a ponta do backend; o
// enquadramento e o Connection são da conexão com o cliente, e quem escreve a resposta os refaz. O Proxy-Status
// com received-status diz que o status veio do backend: um 502 assim não é do frevo.
function relay({ incoming, backend }: BackendResponse): HandlerResponse {
    const proxyStatus = serializeRelayedStatus({ receivedStatus: incoming.head.status, nextHop: backend });
    const headers = appendProxyStatus(selectEndToEndFields(groupFields(incoming.head.fields)), proxyStatus);
    return incoming.kind === RESPONSE_KIND.SWITCHED ? relaySwitch(incoming, headers) : relayResponse(incoming, headers);
}

function relayResponse({ head, body }: ResponseWithBody, headers: RelayedHeaders): HttpResponse {
    return { status: head.status, reason: head.reason, headers, body: relayBody(head, body) };
}

// O 101 do backend chega ao cliente, e as duas conexões viram as pontas de um túnel. Se o cliente tiver ido embora
// antes do 101, a conexão com o backend é encerrada.
function relaySwitch({ head, socket, received }: SwitchedConnection, headers: RelayedHeaders): ProtocolSwitch {
    return {
        reason: head.reason,
        headers,
        protocol: WEBSOCKET_PROTOCOL,
        takeOver: (clientSocket, clientReceived) => openTunnel({ socket: clientSocket, received: clientReceived }, { socket, received }),
        discard: () => socket.destroy(),
    };
}

// Com o tamanho anunciado pelo backend, o cliente recebe o mesmo Content-Length (na resposta a HEAD também, que
// descreve o corpo do GET); sem ele, o corpo segue em chunks, ou até o fechamento para um cliente HTTP/1.0.
function relayBody(head: ResponseHead, body: Readable): StreamedBody | OpenEndedBody {
    const source = { open: () => body, discard: () => body.destroy() };
    const length = findDeclaredLength(head);
    return length === undefined ? source : { ...source, length };
}

// A linha de acesso já diz o tipo do erro; esta traz a explicação, a mesma do corpo da resposta.
function logAndBuildGatewayError(error: GatewayError, { logger, locale }: ExplanationOutput): HttpResponse {
    const backend = error.nextHop === undefined ? undefined : serializeAuthority(error.nextHop);
    logger.warn(PROXY_MESSAGES.generatedResponse(error.status, error.message), { status: error.status, error: error.error, backend });
    const headers = new Map([[HEADER.PROXY_STATUS, serializeGeneratedStatus(error)]]);
    return { status: error.status, headers, body: error.message[locale] + LF };
}