import { CONNECTION_OPTION, HEADER } from "../http/constants.js";
import type { ConnectionInfo } from "../http/handler.js";
import { selectEndToEndFields } from "../http/hop-by-hop.js";
import type { OutgoingRequest } from "../http/outgoing-request.js";
import type { HttpRequest } from "../http/request.js";
import { requestsWebSocket, WEBSOCKET_PROTOCOL } from "../http/upgrade.js";
import { serializeAuthority, type BackendAddress } from "./backend-address.js";
import { describeForwarding, FORWARDING_FIELDS } from "./forwarding-fields.js";

// Os dois saltos da requisição: de onde ela veio (a conexão do cliente) e para onde vai (o backend), por uma conexão que
// pode servir a outras depois, ou só a esta.
export interface Hops {
    client: ConnectionInfo;
    backend: BackendAddress;
    reusesConnections: boolean;
}

// A requisição do cliente reescrita para o próximo salto: os campos de ponta a ponta seguem, os da conexão
// com o cliente ficam, e o proxy acrescenta os da sua própria conexão com o backend.
export function buildForwardedRequest(request: HttpRequest, hops: Hops): OutgoingRequest {
    const headers = new Map([...selectForwardableFields(request.headers), ...describeNextHop(request, hops)]);
    return { method: request.method, target: request.target, headers, body: request.body };
}

function selectForwardableFields(headers: ReadonlyMap<string, string>): Map<string, string> {
    const fields = selectEndToEndFields(headers);
    // O frevo já leu o corpo inteiro: quem responde ao "Expect: 100-continue" é a conexão com o cliente.
    fields.delete(HEADER.EXPECT);
    // O proxy descreve o salto que ele mesmo viu: um X-Forwarded-Host ou -Proto enviado pelo cliente não chega ao backend.
    FORWARDING_FIELDS.forEach((name) => fields.delete(name));

    return fields;
}

function describeNextHop(request: HttpRequest, hops: Hops): Map<string, string> {
    return new Map([
        ...describeConnection(request, hops),
        // O Host do cliente segue como veio, para que redirecionamentos e links gerados pelo backend apontem para o
        // proxy. Só um cliente HTTP/1.0 pode chegar sem ele, e o HTTP/1.1 do backend o exige (RFC 9112 §3.2).
        [HEADER.HOST, request.headers.get(HEADER.HOST) ?? serializeAuthority(hops.backend)],
        ...describeForwarding(request, hops.client),
    ]);
}

// RFC 9112 §9.3: sem o Connection, uma conexão HTTP/1.1 continua aberta, e o pool a reaproveita; quem não vai
// reaproveitá-la avisa com o close. No pedido de WebSocket,
// os campos de upgrade são deste salto, e o proxy os refaz para que o backend aceite ou recuse a troca. Os pedidos de
// upgrade para outros protocolos seguem como requisições comuns.
function describeConnection(request: HttpRequest, { reusesConnections }: Hops): [string, string][] {
    if (requestsWebSocket(request)) {
        return [
            [HEADER.CONNECTION, CONNECTION_OPTION.UPGRADE],
            [HEADER.UPGRADE, WEBSOCKET_PROTOCOL],
        ];
    }
    return reusesConnections ? [] : [[HEADER.CONNECTION, CONNECTION_OPTION.CLOSE]];
}
