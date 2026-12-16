import { HEADER } from "../http/constants.js";
import type { OutgoingRequest } from "../http/outgoing-request.js";
import { succeed, type Result } from "../shared/result.js";
import { parsePathPrefix, PATH_SEPARATOR, startsWithPrefix } from "./path-prefix.js";

// Decidida uma vez, na partida: o handler só a aplica, sem perguntar a cada requisição se há reescrita. O prefixo
// removido acompanha a função, para a configuração mostrada no painel.
export type PathRewrite = ((request: OutgoingRequest) => OutgoingRequest) & { readonly strippedPrefix?: string };

export const KEEP_PATH: PathRewrite = (request) => request;

// O caso comum em desenvolvimento: o front chama /api/... no mesmo endereço, e o backend não conhece o /api.
export function createPrefixStripper(text: string): Result<PathRewrite, string> {
    const prefix = parsePathPrefix(text);
    return prefix.ok ? succeed(stripperOf(prefix.value)) : prefix;
}

function stripperOf(prefix: string): PathRewrite {
    return Object.assign((request: OutgoingRequest) => stripPrefix(request, prefix), { strippedPrefix: prefix });
}

// Uma requisição fora do prefixo segue sem mudança. Com ele, o backend recebe o caminho sem o prefixo e, em
// X-Forwarded-Prefix, o que foi removido, para montar links que voltem a passar pelo proxy.
function stripPrefix(request: OutgoingRequest, prefix: string): OutgoingRequest {
    return startsWithPrefix(request.target, prefix) ? removePrefix(request, prefix) : request;
}

function removePrefix(request: OutgoingRequest, prefix: string): OutgoingRequest {
    const headers = new Map([...request.headers, [HEADER.X_FORWARDED_PREFIX, prefix]]);
    return { ...request, target: withLeadingSlash(request.target.slice(prefix.length)), headers };
}

// Sem o prefixo, o que sobra pode ser vazio ("/api") ou só a query ("/api?x=1"), e o alvo precisa começar com "/".
function withLeadingSlash(remainder: string): string {
    return remainder.startsWith(PATH_SEPARATOR) ? remainder : PATH_SEPARATOR + remainder;
}
