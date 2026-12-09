import {
    COMPLETION,
    EXCHANGE_KIND,
    EXCHANGE_PHASE,
    FAILED_HOP,
    FRAMING,
    PROXY_ERROR,
    RESPONSE_ORIGIN,
    type ExchangeEvent,
    type ReceivedRequest,
    type RecordedResponse,
} from "@frevo/events";
import { randomUUID } from "node:crypto";
import { HEAD_ENCODING, LF, NOT_FOUND_INDEX } from "../http/constants.js";
import { decodeForMessage } from "../http/received-text.js";
import type { Refusal, RefusalHandler, RefusalResponse } from "../http/refusal.js";
import { reasonPhraseOf } from "../http/status.js";
import { listHeaders } from "./recorded-message.js";
import { withRequestIdHeader } from "./request-id.js";
import { recordSafely, type TrafficSettings } from "./traffic-settings.js";

// O bastante para uma request line comum; uma de 16 KiB não ajudaria ninguém no painel.
const MAX_FIRST_LINE_BYTES = 1_024;
const CARRIAGE_RETURN = /\r$/;
const NO_ATTEMPTS: ExchangeEvent["attempts"] = [];

// O que se sabe de uma recusa, para montar o evento.
interface RefusedExchange {
    id: string;
    requestId: string;
    refusal: Refusal;
    response: RefusalResponse;
}

// Um decorador da resposta às recusas, como o recordTraffic é do handler. A recusa ganha um X-Request-Id, sempre novo
// (a cabeça não foi lida, e o do cliente não é conhecido), e vira uma troca com os dois eventos, um seguido do outro.
export function recordRefusals(respond: RefusalHandler, settings: TrafficSettings): RefusalHandler {
    return (refusal) => {
        const requestId = randomUUID();
        const response = withRequestIdHeader(respond(refusal), requestId);
        const started = describeRefusal({ id: settings.nextId(), requestId, refusal, response }, settings);
        recordSafely(settings.recorder, started);
        recordSafely(settings.recorder, describeEnd(started, response));
        return response;
    };
}

// A troca começou quando chegou o primeiro byte da requisição, e a resposta é a cabeça que a conexão vai enviar.
function describeRefusal({ id, requestId, refusal, response }: RefusedExchange, settings: TrafficSettings): ExchangeEvent {
    const { status } = response;
    return {
        id,
        requestId,
        phase: EXCHANGE_PHASE.STARTED,
        kind: EXCHANGE_KIND.HTTP,
        startedAt: new Date(settings.wallClock().getTime() - refusal.waitedMs).toISOString(),
        client: { address: refusal.connection.remoteAddress },
        received: describeReceived(refusal.received),
        attempts: NO_ATTEMPTS,
        response: describeResponse(response),
        timings: { firstByteMs: refusal.waitedMs },
        error: { type: PROXY_ERROR.HTTP_REQUEST_ERROR, origin: RESPONSE_ORIGIN.CONNECTION, hop: FAILED_HOP.CLIENT_FREVO, status },
    };
}

// A cabeça que a conexão vai enviar, com o tamanho do corpo já conhecido.
function describeResponse(response: RefusalResponse): RecordedResponse {
    const { status } = response;
    return {
        status,
        reason: response.reason ?? reasonPhraseOf(status),
        origin: RESPONSE_ORIGIN.CONNECTION,
        headers: listHeaders(response.headers ?? new Map()),
        framing: FRAMING.CONTENT_LENGTH,
    };
}

// A resposta de uma recusa é curta e já está na memória: sai inteira, logo depois da cabeça.
function describeEnd(started: ExchangeEvent, response: RefusalResponse): ExchangeEvent {
    return {
        ...started,
        phase: EXCHANGE_PHASE.FINISHED,
        timings: { ...started.timings, totalMs: started.timings.firstByteMs },
        outcome: { completion: COMPLETION.COMPLETE, bodyBytes: Buffer.byteLength(response.body) },
    };
}

function describeReceived(received: Buffer): ReceivedRequest {
    return { firstLine: readFirstLine(received), bytes: received.length };
}

// Até o fim da primeira linha, ou até o limite numa linha longa demais; legível, como nas mensagens de erro.
function readFirstLine(received: Buffer): string {
    const end = Math.min(findLineEnd(received), MAX_FIRST_LINE_BYTES);
    return decodeForMessage(received.subarray(0, end).toString(HEAD_ENCODING)).replace(CARRIAGE_RETURN, "");
}

// Sem o fim da linha, ela ainda estava chegando quando a conexão desistiu: vale o que veio.
function findLineEnd(received: Buffer): number {
    const lineEnd = received.indexOf(LF);
    return lineEnd === NOT_FOUND_INDEX ? received.length : lineEnd;
}
