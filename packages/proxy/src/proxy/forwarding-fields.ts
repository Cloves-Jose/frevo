import net from "node:net";
import { HEADER } from "../http/constants.js";
import type { ConnectionInfo } from "../http/handler.js";
import type { HttpRequest } from "../http/request.js";

const ADDRESS_LIST_SEPARATOR = ", ";
// O frevo só aceita conexões em texto puro, por enquanto: o cliente sempre chegou por HTTP, e não por HTTPS.
const CLIENT_PROTOCOL = "http";
// Num socket que aceita IPv4 e IPv6 ao mesmo tempo, um cliente IPv4 aparece como um endereço IPv6 "mapeado".
const IPV4_MAPPED_PREFIX = "::ffff:";

// Campos de fato, fora das RFCs, que todo framework sabe ler. Contam ao backend o que a conexão própria do proxy
// esconde: quem é o cliente, por qual protocolo e por qual host ele chegou e, quando o caminho é reescrito, qual
// prefixo foi removido. Só o proxy os escreve: os que vierem do cliente são descartados.
export const FORWARDING_FIELDS: readonly string[] = [
    HEADER.X_FORWARDED_FOR,
    HEADER.X_FORWARDED_HOST,
    HEADER.X_FORWARDED_PREFIX,
    HEADER.X_FORWARDED_PROTO,
];

export function describeForwarding(request: HttpRequest, client: ConnectionInfo): Map<string, string> {
    return new Map([
        [HEADER.X_FORWARDED_FOR, appendClientAddress(request.headers.get(HEADER.X_FORWARDED_FOR), client)],
        [HEADER.X_FORWARDED_PROTO, CLIENT_PROTOCOL],
        ...describeOriginalHost(request),
    ]);
}

// A lista cresce a cada proxy no caminho: o cliente original fica no começo, e cada proxy acrescenta quem lhe
// entregou a requisição. O começo pode ter sido forjado pelo cliente; só os endereços acrescentados por
// proxies confiáveis, contados do fim, merecem crédito, e quantos são é decisão do backend.
function appendClientAddress(addressesSoFar: string | undefined, client: ConnectionInfo): string {
    const clientAddress = unmapIpv4Address(client.remoteAddress);
    return addressesSoFar === undefined ? clientAddress : addressesSoFar + ADDRESS_LIST_SEPARATOR + clientAddress;
}

// Um cliente HTTP/1.0 pode ter chegado sem Host; sem ele, não há host original para contar.
function describeOriginalHost(request: HttpRequest): [string, string][] {
    const host = request.headers.get(HEADER.HOST);
    return host === undefined ? [] : [[HEADER.X_FORWARDED_HOST, host]];
}

// "::ffff:127.0.0.1" vira "127.0.0.1", a forma que o backend espera e que um proxy de produção enviaria.
function unmapIpv4Address(address: string): string {
    const embeddedAddress = address.slice(IPV4_MAPPED_PREFIX.length);
    return isIpv4Mapped(address) ? embeddedAddress : address;
}

function isIpv4Mapped(address: string): boolean {
    return address.toLowerCase().startsWith(IPV4_MAPPED_PREFIX) && net.isIPv4(address.slice(IPV4_MAPPED_PREFIX.length));
}
