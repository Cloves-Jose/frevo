import type { Locale } from "@frevo/events";
import { LF } from "./constants.js";
import type { ConnectionInfo } from "./handler.js";
import type { ProtocolError } from "./parse-result.js";
import type { HttpResponse, InMemoryBody } from "./response.js";

// Uma requisição que a conexão recusa antes de qualquer handler: malformada, grande demais, lenta demais, ou de uma
// versão ou de um método que o frevo não atende.
export interface Refusal {
    error: ProtocolError;
    // Os bytes da requisição recusada que já tinham chegado.
    received: Buffer;
    connection: ConnectionInfo;
    // Desde o primeiro byte da requisição que ficou esperando o resto; zero para a que chegou inteira de uma vez.
    waitedMs: number;
}

// A resposta de uma recusa é sempre curta e já está na memória: a conexão a envia e fecha.
export type RefusalResponse = HttpResponse & { body: InMemoryBody };

// Quem cria a conexão decide como ela responde às próprias recusas: o que acrescentar à resposta (o Proxy-Status, no
// modo proxy) e o que registrar. A conexão não sabe se está na frente de um backend, nem que há um painel.
export type RefusalHandler = (refusal: Refusal) => RefusalResponse;

// O padrão: o status e a explicação do parser, no idioma escolhido na partida, e nada mais.
export function respondToRefusalsIn(locale: Locale): RefusalHandler {
    return ({ error }) => ({ status: error.status, body: error.message[locale] + LF });
}
