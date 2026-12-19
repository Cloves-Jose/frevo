import type { LocalizedText } from "../shared/localized-text.js";
import { fail, succeed, type Failure, type Result } from "../shared/result.js";
import { NOT_FOUND_INDEX } from "./constants.js";
import { HTTP_MESSAGES } from "./messages.js";
import { decodeForMessage } from "./received-text.js";

const PATH_SEPARATOR = "/";
const QUERY_SEPARATOR = "?";
const NO_QUERY = "";
export const EMPTY_SEGMENT = "";
// O caminho começa com "/", então o primeiro item da divisão é sempre vazio e é descartado.
const FIRST_SEGMENT_INDEX = 1;

export interface RequestTarget {
    // Como chegou: quem decodifica é quem o interpreta, como o roteador. O proxy só o repassa.
    path: string;
    query: URLSearchParams;
}

interface SplitTarget {
    path: string;
    query: string;
}

// RFC 9112 §3.2.1: na forma de origem, o alvo é um caminho absoluto seguido, opcionalmente, de "?" e da query.
export function parseTarget(target: string): Result<RequestTarget, LocalizedText> {
    if (!target.startsWith(PATH_SEPARATOR)) {
        return fail(HTTP_MESSAGES.targetOutsideOriginForm(decodeForMessage(target)));
    }

    const { path, query } = splitAtQuery(target);
    return succeed({ path, query: new URLSearchParams(query) });
}

// RFC 3986 §2.1: a codificação percentual representa bytes quaisquer, mas os segmentos são lidos como texto UTF-8.
export function decodePathSegments(path: string): Result<string[], LocalizedText> {
    const segments = decodeSegments(splitPathSegments(path));
    return segments.ok ? segments : fail(HTTP_MESSAGES.invalidPercentEncoding(decodeForMessage(path)));
}

function splitAtQuery(target: string): SplitTarget {
    const queryStart = target.indexOf(QUERY_SEPARATOR);
    if (queryStart === NOT_FOUND_INDEX) {
        return { path: target, query: NO_QUERY };
    }

    return { path: target.slice(0, queryStart), query: target.slice(queryStart + QUERY_SEPARATOR.length) };
}

export function splitPathSegments(path: string): string[] {
    return path.split(PATH_SEPARATOR).slice(FIRST_SEGMENT_INDEX);
}

// Cada segmento é decodificado depois da divisão: assim "%2F" vira "/" dentro do segmento, sem criar um nível novo no caminho.
function decodeSegments(segments: string[]): Result<string[], URIError> {
    try {
        return succeed(segments.map((segment) => decodeURIComponent(segment)));
    } catch (error) {
        return failOnUriError(error);
    }
}

// Só o URIError é esperado (um "%" sem dois dígitos hexadecimais depois); qualquer outro erro é bug e continua subindo.
function failOnUriError(error: unknown): Failure<URIError> {
    if (error instanceof URIError) {
        return fail(error);
    }
    throw error;
}
