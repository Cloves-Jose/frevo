import { randomUUID } from "node:crypto";
import { HEADER } from "../http/constants.js";
import type { HttpRequest } from "../http/request.js";
import type { HandlerResponse } from "../http/response.js";

// O que costuma aparecer num identificador gerado por outro sistema (UUID, ULID, base64), sem espaço nem vírgula: um
// X-Request-Id repetido chega combinado ("a, b") e não é aceito. O limite evita que um cliente encha os logs.
const REQUEST_ID_PATTERN = /^[A-Za-z0-9._:/+=-]{1,200}$/;

// O identificador que o cliente enviou, se for aceitável: assim, um front-end que já gera o seu encontra a requisição
// nos logs do backend com o mesmo valor. Senão, um novo.
export function resolveRequestId(request: HttpRequest): string {
    const received = request.headers.get(HEADER.X_REQUEST_ID);
    return received !== undefined && REQUEST_ID_PATTERN.test(received) ? received : randomUUID();
}

// O campo segue com a requisição: o proxy o encaminha ao backend como qualquer campo de ponta a ponta.
export function withRequestId(request: HttpRequest, requestId: string): HttpRequest {
    return { ...request, headers: new Map([...request.headers, [HEADER.X_REQUEST_ID, requestId]]) };
}

// E volta na resposta, para que o cliente encontre a requisição pelo DevTools do navegador.
export function withRequestIdHeader<Response extends HandlerResponse>(response: Response, requestId: string): Response {
    return { ...response, headers: new Map([...(response.headers ?? []), [HEADER.X_REQUEST_ID, requestId]]) };
}
