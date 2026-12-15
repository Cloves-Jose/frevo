import { ATTEMPT_RESPONDED, FAILED_HOP, RESPONSE_ORIGIN, type Attempt, type ForwardedRequest } from "@frevo/events";
import { listRequestFields, type OutgoingRequest } from "../http/outgoing-request.js";
import type { ResponseReport } from "../http/response.js";
import { optionalField } from "../shared/optional-field.js";
import { listReceivedFields } from "../traffic/recorded-message.js";
import { serializeAuthority, type BackendAddress } from "./backend-address.js";
import type { ExchangeResult, IncomingResponse } from "./backend-exchange.js";
import type { GatewayError } from "./proxy-status.js";

// O que o proxy conta ao registro do tráfego, além da resposta: cada backend tentado, e a última requisição enviada.
export interface ForwardingHistory {
    attempts: readonly Attempt[];
    lastSent: OutgoingRequest | undefined;
}

// Os tempos valem também para a tentativa que falhou: um 502 depois de a conexão abrir mostra quanto ela esperou.
export function describeAttempt(backend: BackendAddress, exchange: ExchangeResult): Attempt {
    const timings = exchange.ok ? exchange.value.timings : exchange.error.timings;
    return {
        backend: serializeAuthority(backend),
        outcome: exchange.ok ? ATTEMPT_RESPONDED : exchange.error.error,
        ...optionalField("connectMs", timings.connectMs),
        ...optionalField("sentMs", timings.sentMs),
    };
}

// A resposta e o backend que a deu.
export interface RelayedAnswer {
    incoming: IncomingResponse;
    backend: BackendAddress;
}

// A resposta veio do backend, e o proxy só a repassou: a cabeça dele vai como chegou, para comparar com a que o
// cliente recebeu.
export function reportRelayed(history: ForwardingHistory, { incoming, backend }: RelayedAnswer): ResponseReport {
    const { status, reason, fields } = incoming.head;
    return {
        ...describeHistory(history),
        origin: RESPONSE_ORIGIN.BACKEND,
        backend: serializeAuthority(backend),
        fromBackend: { status, reason, headers: listReceivedFields(fields) },
    };
}

// O proxy gerou a resposta (502, 503 ou 504), porque a conversa com o backend falhou.
export function reportGatewayError(history: ForwardingHistory, error: GatewayError): ResponseReport {
    return {
        ...describeHistory(history),
        origin: RESPONSE_ORIGIN.PROXY,
        error: { type: error.error, origin: RESPONSE_ORIGIN.PROXY, hop: FAILED_HOP.FREVO_BACKEND, status: error.status },
    };
}

type HistoryReport = Pick<ResponseReport, "attempts" | "forwarded" | "connectMs" | "sentMs">;

// Os tempos da troca são os da última tentativa: a que respondeu, ou a que deu o erro.
function describeHistory({ attempts, lastSent }: ForwardingHistory): HistoryReport {
    const last = attempts.at(-1);
    return {
        attempts,
        ...optionalField("forwarded", describeSent(lastSent)),
        ...optionalField("connectMs", last?.connectMs),
        ...optionalField("sentMs", last?.sentMs),
    };
}

// Sem nenhuma tentativa (nenhum backend de pé), nada foi enviado.
function describeSent(lastSent: OutgoingRequest | undefined): ForwardedRequest | undefined {
    return lastSent === undefined ? undefined : { target: lastSent.target, headers: listRequestFields(lastSent) };
}
