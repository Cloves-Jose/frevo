import { HEADER } from "../http/constants.js";
import type { OutgoingRequest } from "../http/outgoing-request.js";
import { fail, succeed, type Result } from "../shared/result.js";

const PATH_SEPARATOR = "/";
const QUERY_SEPARATOR = "?";
const END_OF_TARGET = "";
// Um ou mais segmentos, cada um começando com "/", sem query, fragmento nem espaço; a barra final é tolerada.
const PREFIX_PATTERN = /^(\/[^/?#\s]+)+\/?$/;
// O prefixo só casa se terminar num limite de segmento: "/api" casa com "/api/users", mas não com "/apis".
const SEGMENT_BOUNDARIES: ReadonlySet<string> = new Set([END_OF_TARGET, PATH_SEPARATOR, QUERY_SEPARATOR]);

// Decidida uma vez, na partida: o handler só a aplica, sem perguntar a cada requisição se há reescrita. O prefixo
// removido acompanha a função, para a configuração mostrada no painel.
export type PathRewrite = ((request: OutgoingRequest) => OutgoingRequest) & { readonly strippedPrefix?: string };

export const KEEP_PATH: PathRewrite = (request) => request;

// O caso comum em desenvolvimento: o front chama /api/... no mesmo endereço, e o backend não conhece o /api.
export function createPrefixStripper(text: string): Result<PathRewrite, string> {
    if (!PREFIX_PATTERN.test(text)) {
        return fail(`Prefixo inválido: "${text}". Use um caminho como /api`);
    }

    const prefix = withoutTrailingSlash(text);
    return succeed(Object.assign((request: OutgoingRequest) => stripPrefix(request, prefix), { strippedPrefix: prefix }));
}

function withoutTrailingSlash(text: string): string {
    return text.endsWith(PATH_SEPARATOR) ? text.slice(0, -PATH_SEPARATOR.length) : text;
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

function startsWithPrefix(target: string, prefix: string): boolean {
    return target.startsWith(prefix) && SEGMENT_BOUNDARIES.has(target.charAt(prefix.length));
}

// Sem o prefixo, o que sobra pode ser vazio ("/api") ou só a query ("/api?x=1"), e o alvo precisa começar com "/".
function withLeadingSlash(remainder: string): string {
    return remainder.startsWith(PATH_SEPARATOR) ? remainder : PATH_SEPARATOR + remainder;
}
