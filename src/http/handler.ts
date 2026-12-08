import type { HttpRequest } from "./request.js";
import type { HttpResponse } from "./response.js";

// O que a requisição não diz e só a conexão sabe: de onde ela veio.
export interface ConnectionInfo {
    remoteAddress: string;
}

// Quem atende a requisição já lida: o roteador da aplicação ou o proxy. A conexão não sabe qual dos dois.
export type RequestHandler = (request: HttpRequest, connection: ConnectionInfo) => Promise<HttpResponse>;
