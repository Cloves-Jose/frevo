import type { LocalizedText } from "../shared/localized-text.js";
import { fail, succeed, type Result } from "../shared/result.js";
import { PROXY_MESSAGES } from "./messages.js";

export const PATH_SEPARATOR = "/";
const QUERY_SEPARATOR = "?";
// Só aparece num Location: o alvo de uma requisição não leva fragmento.
const FRAGMENT_SEPARATOR = "#";
const END_OF_TARGET = "";
// Um ou mais segmentos, cada um começando com "/", sem query, fragmento nem espaço; a barra final é tolerada.
const PREFIX_PATTERN = /^(\/[^/?#\s]+)+\/?$/;
// O prefixo só casa se terminar num limite de segmento: "/api" casa com "/api/users", mas não com "/apis".
const SEGMENT_BOUNDARIES: ReadonlySet<string> = new Set([END_OF_TARGET, PATH_SEPARATOR, QUERY_SEPARATOR, FRAGMENT_SEPARATOR]);

// "/api/" e "/api" são o mesmo prefixo, guardado sem a barra final.
export function parsePathPrefix(text: string): Result<string, LocalizedText> {
    return PREFIX_PATTERN.test(text) ? succeed(withoutTrailingSlash(text)) : fail(PROXY_MESSAGES.invalidPrefix(text));
}

export function startsWithPrefix(path: string, prefix: string): boolean {
    return path.startsWith(prefix) && SEGMENT_BOUNDARIES.has(path.charAt(prefix.length));
}

function withoutTrailingSlash(text: string): string {
    return text.endsWith(PATH_SEPARATOR) ? text.slice(0, -PATH_SEPARATOR.length) : text;
}
