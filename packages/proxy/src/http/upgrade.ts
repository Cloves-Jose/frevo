import { CONNECTION_OPTION, HEADER, HTTP_VERSION } from "./constants.js";
import type { FieldValue } from "./fields.js";
import { listConnectionOptions } from "./keep-alive.js";
import type { HttpRequest } from "./request.js";

// RFC 6455 §4.1: o nome do protocolo WebSocket no Upgrade.
export const WEBSOCKET_PROTOCOL = "websocket";

const PROTOCOL_SEPARATOR = ",";
// RFC 9110 §7.8: protocol = protocol-name ["/" protocol-version].
const PROTOCOL_VERSION_SEPARATOR = "/";
const NO_PROTOCOLS = "";

// RFC 9110 §7.8: o cliente pede a troca listando os protocolos no Upgrade e marcando o Upgrade como deste salto no
// Connection. O Upgrade não existe no HTTP/1.0, e quem o recebe ali o ignora.
export function requestsWebSocket(request: HttpRequest): boolean {
    return (
        request.version !== HTTP_VERSION.V1_0 &&
        listConnectionOptions(request.headers).includes(CONNECTION_OPTION.UPGRADE) &&
        offersWebSocket(request.headers)
    );
}

// O Upgrade traz o WebSocket entre os protocolos: na requisição, os que o cliente aceita; no 101, o escolhido.
export function offersWebSocket(headers: ReadonlyMap<string, FieldValue>): boolean {
    return listUpgradeProtocols(headers).includes(WEBSOCKET_PROTOCOL);
}

// Os nomes são comparados sem diferenciar maiúsculas, e a versão de cada um não importa para o frevo.
function listUpgradeProtocols(headers: ReadonlyMap<string, FieldValue>): string[] {
    const value = [headers.get(HEADER.UPGRADE) ?? NO_PROTOCOLS].flat().join(PROTOCOL_SEPARATOR);
    return value.split(PROTOCOL_SEPARATOR).map((protocol) => readProtocolName(protocol));
}

function readProtocolName(protocol: string): string {
    const [name = NO_PROTOCOLS] = protocol.split(PROTOCOL_VERSION_SEPARATOR);
    return name.trim().toLowerCase();
}
