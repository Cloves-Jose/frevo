import type { ConnectionInfo, RequestHandler } from "../../src/http/handler.js";
import type { HttpRequest } from "../../src/http/request.js";
import { isProtocolSwitch, type HandlerResponse, type HttpResponse, type ProtocolSwitch } from "../../src/http/response.js";

export type HttpOnlyHandler = (request: HttpRequest, connection: ConnectionInfo) => Promise<HttpResponse>;

// Para os testes que só esperam respostas HTTP: o handler falha o teste se pedir a troca de protocolo.
export function expectingHttpResponses(handle: RequestHandler): HttpOnlyHandler {
  return async (request, connection) => expectHttpResponse(await handle(request, connection));
}

export function expectHttpResponse(response: HandlerResponse): HttpResponse {
  if (isProtocolSwitch(response)) {
    throw new Error("Esperava uma resposta HTTP, e não a troca de protocolo");
  }
  return response;
}

export function expectProtocolSwitch(response: HandlerResponse): ProtocolSwitch {
  if (!isProtocolSwitch(response)) {
    throw new Error(`Esperava a troca de protocolo, e não uma resposta ${response.status}`);
  }
  return response;
}
