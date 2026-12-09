import {
    EXCHANGE_KIND,
    FRAMING,
    type ExchangeKind,
    type ForwardedRequest,
    type Framing,
    type HeaderList,
    type RecordedRequest,
    type RecordedResponse,
} from "@frevo/events";
import { HEADER, METHOD } from "../http/constants.js";
import type { FieldValue } from "../http/fields.js";
import type { HttpRequest } from "../http/request.js";
import { hasKnownLength, isInMemoryBody, isProtocolSwitch, type HandlerResponse, type HttpResponse } from "../http/response.js";
import { acceptsChunkedResponse, chooseBodyFraming } from "../http/response-framing.js";
import { isBodilessStatus, reasonPhraseOf, STATUS_CODE } from "../http/status.js";
import { optionalField } from "../shared/optional-field.js";

// A requisição como chegou; e, no proxy, como foi enviada ao backend.
export function recordRequest(request: HttpRequest, forwarded: ForwardedRequest | undefined): RecordedRequest {
    return {
        method: request.method,
        target: request.target,
        version: request.version,
        headers: listHeaders(request.headers),
        bodyBytes: request.body.length,
        ...optionalField("forwarded", forwarded),
    };
}

// Sem a origem, que vem do relato do handler, e não da resposta.
export function recordResponse(response: HandlerResponse, request: HttpRequest): Omit<RecordedResponse, "origin"> {
    const status = isProtocolSwitch(response) ? STATUS_CODE.SWITCHING_PROTOCOLS : response.status;
    return {
        status,
        reason: response.reason ?? reasonPhraseOf(status),
        headers: listHeaders(response.headers ?? new Map()),
        framing: isProtocolSwitch(response) ? FRAMING.NONE : describeFraming(response, request),
    };
}

export function describeKind(response: HandlerResponse): ExchangeKind {
    if (isProtocolSwitch(response)) {
        return EXCHANGE_KIND.WEBSOCKET;
    }
    return isInMemoryBody(response.body) || hasKnownLength(response.body) ? EXCHANGE_KIND.HTTP : EXCHANGE_KIND.STREAM;
}

// A resposta a HEAD descreve um corpo que não vai, e 204 e 304 não têm corpo.
export function sendsBody(response: HttpResponse, request: HttpRequest): boolean {
    return request.method !== METHOD.HEAD && !isBodilessStatus(response.status);
}

// Um campo por par, com os de vários valores (Set-Cookie) em vários pares, como saem na cabeça.
export function listHeaders(headers: ReadonlyMap<string, FieldValue>): HeaderList {
    return [...headers].flatMap(([name, value]) => [value].flat().map((single) => [name, single] as const));
}

// Lido da mesma escolha que quem escreve a resposta faz, sem decidir de novo.
function describeFraming(response: HttpResponse, request: HttpRequest): Framing {
    if (!sendsBody(response, request)) {
        return FRAMING.NONE;
    }
    const framing = chooseBodyFraming(response, { acceptsChunked: acceptsChunkedResponse(request) });
    if (framing.closesConnection) {
        return FRAMING.CLOSE;
    }
    return framing.fields.has(HEADER.TRANSFER_ENCODING) ? FRAMING.CHUNKED : FRAMING.CONTENT_LENGTH;
}
