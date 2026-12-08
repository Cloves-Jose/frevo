import type { HttpRequest } from "./request.js";
import type { HttpResponse } from "./response.js";

// Quem atende a requisição já lida: o roteador da aplicação ou o proxy. A conexão não sabe qual dos dois.
export type RequestHandler = (request: HttpRequest) => Promise<HttpResponse>;
