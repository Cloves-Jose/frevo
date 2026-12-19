import type { Locale } from "@frevo/events";
import { withFields, type Logger } from "../shared/logger.js";
import { HEADER } from "./constants.js";
import type { HttpRequest } from "./request.js";
import type { HandlerResponse, InterimResponse } from "./response.js";

// O que a requisição não diz e só a conexão sabe: de onde ela veio e quanto levou para chegar, desde o primeiro byte
// que ficou esperando o resto (zero para a que chegou inteira de uma vez). Sem a porta, se o socket já tinha fechado.
export interface ConnectionInfo {
    remoteAddress: string;
    remotePort?: number;
    receiveMs?: number;
    // Envia ao cliente uma resposta provisória, antes da que o handler devolve. Ausente para um cliente HTTP/1.0, que a
    // tomaria pela final (RFC 9110 §15.2).
    sendInterim?: (response: InterimResponse) => void;
}

// Quem atende a requisição já lida: o roteador da aplicação ou o proxy. A conexão não sabe qual dos dois. A resposta
// pode ser a troca de protocolo da conexão (101), e aí quem a devolveu assume a conexão.
export type RequestHandler = (request: HttpRequest, connection: ConnectionInfo) => Promise<HandlerResponse>;

// Onde um handler explica uma resposta que ele mesmo gerou: no log, e no corpo, no idioma escolhido na partida.
export interface ExplanationOutput {
    logger: Logger;
    locale: Locale;
}

// As linhas que um handler escreve sobre a requisição levam o X-Request-Id que o registro do tráfego deu a ela: é o
// que as liga à linha de acesso e às do backend.
export function scopeLoggerTo(request: HttpRequest, logger: Logger): Logger {
    return withFields(logger, { requestId: request.headers.get(HEADER.X_REQUEST_ID) });
}
