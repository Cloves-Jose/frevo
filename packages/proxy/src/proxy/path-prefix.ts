import { fail, succeed, type Result } from "../shared/result.js";

export const PATH_SEPARATOR = "/";
const QUERY_SEPARATOR = "?";
const END_OF_TARGET = "";
// Um ou mais segmentos, cada um começando com "/", sem query, fragmento nem espaço; a barra final é tolerada.
const PREFIX_PATTERN = /^(\/[^/?#\s]+)+\/?$/;
// O prefixo só casa se terminar num limite de segmento: "/api" casa com "/api/users", mas não com "/apis".
const SEGMENT_BOUNDARIES: ReadonlySet<string> = new Set([END_OF_TARGET, PATH_SEPARATOR, QUERY_SEPARATOR]);

// "/api/" e "/api" são o mesmo prefixo, guardado sem a barra final.
export function parsePathPrefix(text: string): Result<string, string> {
    return PREFIX_PATTERN.test(text) ? succeed(withoutTrailingSlash(text)) : fail(`Prefixo inválido: "${text}". Use um caminho como /api`);
}

export function startsWithPrefix(target: string, prefix: string): boolean {
    return target.startsWith(prefix) && SEGMENT_BOUNDARIES.has(target.charAt(prefix.length));
}

function withoutTrailingSlash(text: string): string {
    return text.endsWith(PATH_SEPARATOR) ? text.slice(0, -PATH_SEPARATOR.length) : text;
}
