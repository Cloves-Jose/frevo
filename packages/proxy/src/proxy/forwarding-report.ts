import { ATTEMPT_RESPONDED, FAILED_HOP, RESPONSE_ORIGIN, type Attempt, type ForwardedRequest } from "@frevo/events";
import type { OutgoingRequest } from "../http/outgoing-request.js";
import type { ResponseReport } from "../http/response.js";
import { optionalField } from "../shared/optional-field.js";
import { listHeaders } from "../traffic/recorded-message.js";
import { serializeAuthority, type BackendAddress } from "./backend-address.js";
import type { ExchangeResult, IncomingResponse } from "./backend-exchange.js";
import type { GatewayError } from "./proxy-status.js";

// O que o proxy conta ao registro do tráfego, além da resposta: cada backend tentado, e a última requisição enviada.
export interface ForwardingHistory {
    attempts: readonly Attempt[];
    lastSent: OutgoingRequest | undefined;
}

export function describeAttempt(backend: BackendAddress, exchange: ExchangeResult): Attempt {
    return {
        backend: serializeAuthority(backend),
        outcome: exchange.ok ? ATTEMPT_RESPONDED : exchange.error.error,
        ...optionalField("connectMs", exchange.ok ? exchange.value.connectMs : undefined),
    };
}

// A resposta e o backend que a deu.
export interface RelayedAnswer {
    incoming: IncomingResponse;
    backend: BackendAddress;
}

// A resposta veio do backend, e o proxy só a repassou.
export function reportRelayed(history: ForwardingHistory, { incoming, backend }: RelayedAnswer): ResponseReport {
    return {
        ...describeHistory(history),
        origin: RESPONSE_ORIGIN.BACKEND,
        backend: serializeAuthority(backend),
        connectMs: incoming.connectMs,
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

function describeHistory({ attempts, lastSent }: ForwardingHistory): Pick<ResponseReport, "attempts" | "forwarded"> {
    return { attempts, ...optionalField("forwarded", describeSent(lastSent)) };
}

// Sem nenhuma tentativa (nenhum backend de pé), nada foi enviado.
function describeSent(lastSent: OutgoingRequest | undefined): ForwardedRequest | undefined {
    return lastSent === undefined ? undefined : { target: lastSent.target, headers: listHeaders(lastSent.headers) };
}
