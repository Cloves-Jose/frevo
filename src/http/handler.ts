import type { HttpRequest } from "./request.js";
import type { HandlerResponse } from "./response.js";

// O que a requisição não diz e só a conexão sabe: de onde ela veio.
export interface ConnectionInfo {
    remoteAddress: string;
}

// Quem atende a requisição já lida: o roteador da aplicação ou o proxy. A conexão não sabe qual dos dois. A resposta
// pode ser a troca de protocolo da conexão (101), e aí quem a devolveu assume a conexão.
export type RequestHandler = (request: HttpRequest, connection: ConnectionInfo) => Promise<HandlerResponse>;
