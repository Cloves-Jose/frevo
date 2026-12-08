import { CONNECTION_OPTION, HEADER } from "../http/constants.js";
import { selectEndToEndFields } from "../http/hop-by-hop.js";
import type { OutgoingRequest } from "../http/outgoing-request.js";
import type { HttpRequest } from "../http/request.js";
import { serializeAuthority, type BackendAddress } from "./backend-address.js";

// A requisição do cliente reescrita para o próximo salto: os campos de ponta a ponta seguem, os da conexão
// com o cliente ficam, e o proxy acrescenta os da sua própria conexão com o backend.
export function buildForwardedRequest(request: HttpRequest, backend: BackendAddress): OutgoingRequest {
    const headers = selectEndToEndFields(request.headers);
    // O frevo já leu o corpo inteiro: repassar "Expect: 100-continue" faria o backend mandar um 100 que ninguém espera.
    headers.delete(HEADER.EXPECT);
    // Uma conexão por requisição, por enquanto: o backend fecha depois de responder.
    headers.set(HEADER.CONNECTION, CONNECTION_OPTION.CLOSE);
    // O Host do cliente segue como veio, para que redirecionamentos e links gerados pelo backend apontem para o proxy.
    // Só um cliente HTTP/1.0 pode chegar sem ele, e o HTTP/1.1 do backend o exige (RFC 9112 §3.2).
    headers.set(HEADER.HOST, request.headers.get(HEADER.HOST) ?? serializeAuthority(backend));

    return { method: request.method, target: request.target, headers, body: request.body };
}
