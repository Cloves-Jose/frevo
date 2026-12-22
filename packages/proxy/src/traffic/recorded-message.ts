import {
    EXCHANGE_KIND,
    FRAMING,
    type ClientAddress,
    type ExchangeKind,
    type ForwardedRequest,
    type Framing,
    type HeaderList,
    type RecordedRequest,
    type RecordedResponse,
} from "@frevo/events";
import { HEADER } from "../http/constants.js";
import type { FieldValue, HeaderField } from "../http/fields.js";
import type { ConnectionInfo } from "../http/handler.js";
import type { HttpRequest } from "../http/request.js";
import {
    hasKnownLength,
    isInMemoryBody,
    isProtocolSwitch,
    listHeadFields,
    listSwitchHeadFields,
    type HandlerResponse,
    type HttpResponse,
    type ProtocolSwitch,
} from "../http/response.js";
import type { BodyFraming } from "../http/response-framing.js";
import { planHead, type WriteOptions } from "../http/response-writer.js";
import { isBodilessStatus, reasonPhraseOf, STATUS_CODE } from "../http/status.js";
import { optionalField } from "../shared/optional-field.js";

export function describeClient(connection: ConnectionInfo): ClientAddress {
    return { address: connection.remoteAddress, ...optionalField("port", connection.remotePort) };
}

// O que a descrição da requisição precisa da troca: a requisição e se ela ficou guardada para ser repetida.
interface RequestRecording {
    request: HttpRequest;
    replayable: boolean;
}

// A requisição como chegou; e, no proxy, como foi enviada ao backend.
export function recordRequest({ request, replayable }: RequestRecording, forwarded: ForwardedRequest | undefined): RecordedRequest {
    return {
        method: request.method,
        target: request.target,
        version: request.version,
        headers: listHeaders(request.headers),
        bodyBytes: request.body.length,
        replayable,
        ...optionalField("forwarded", forwarded),
    };
}

// A resposta que o cliente recebe, sem a origem e a cabeça do backend, que vêm do relato do handler. As opções de
// escrita, as mesmas do writer, dizem o enquadramento, a persistência da conexão e se o corpo vai (não na resposta a
// HEAD).
type RecordedHead = Omit<RecordedResponse, "origin" | "fromBackend">;

export function recordResponse(response: HandlerResponse, options: WriteOptions): RecordedHead {
    return isProtocolSwitch(response) ? recordSwitch(response) : recordHttpResponse(response, options);
}

// A cabeça como o writer vai escrevê-la, com os campos de enquadramento e de conexão que ele acrescenta.
export function recordHttpResponse(response: HttpResponse, options: WriteOptions): RecordedHead {
    const { framing, head } = planHead(response, options);
    return {
        status: response.status,
        reason: response.reason ?? reasonPhraseOf(response.status),
        headers: listHeaders(listHeadFields(response, head)),
        framing: sendsBody(response, options) ? describeFraming(framing) : FRAMING.NONE,
    };
}

function recordSwitch(response: ProtocolSwitch): RecordedHead {
    const status = STATUS_CODE.SWITCHING_PROTOCOLS;
    return { status, reason: response.reason ?? reasonPhraseOf(status), headers: listHeaders(listSwitchHeadFields(response)), framing: FRAMING.NONE };
}

export function describeKind(response: HandlerResponse): ExchangeKind {
    if (isProtocolSwitch(response)) {
        return EXCHANGE_KIND.WEBSOCKET;
    }
    return isInMemoryBody(response.body) || hasKnownLength(response.body) ? EXCHANGE_KIND.HTTP : EXCHANGE_KIND.STREAM;
}

// A resposta a HEAD descreve um corpo que não vai, e 204 e 304 não têm corpo.
export function sendsBody(response: HttpResponse, options: WriteOptions): boolean {
    return options.includeBody && !isBodilessStatus(response.status);
}

// Um campo por par, com os de vários valores (Set-Cookie) em vários pares, como saem na cabeça.
export function listHeaders(headers: ReadonlyMap<string, FieldValue>): HeaderList {
    return [...headers].flatMap(([name, value]) => [value].flat().map((single) => [name, single] as const));
}

// As linhas como chegaram, na ordem e sem combinar as repetidas.
export function listReceivedFields(fields: readonly HeaderField[]): HeaderList {
    return fields.map(({ name, value }) => [name, value] as const);
}

// Lido da mesma escolha que quem escreve a resposta faz, sem decidir de novo.
function describeFraming(framing: BodyFraming): Framing {
    if (framing.closesConnection) {
        return FRAMING.CLOSE;
    }
    return framing.fields.has(HEADER.TRANSFER_ENCODING) ? FRAMING.CHUNKED : FRAMING.CONTENT_LENGTH;
}
