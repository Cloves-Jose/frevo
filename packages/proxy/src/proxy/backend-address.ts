import type { LocalizedText } from "../shared/localized-text.js";
import type { NonEmptyArray } from "../shared/non-empty-array.js";
import { fail, succeed, type Result } from "../shared/result.js";
import { PROXY_MESSAGES } from "./messages.js";

const PORT_ONLY_PATTERN = /^\d+$/;
const SCHEME_SEPARATOR = "://";
const DEFAULT_HOST = "localhost";
const HTTP_SCHEME = "http";
const HTTP_PROTOCOL = `${HTTP_SCHEME}:`;
const DEFAULT_HTTP_PORT = 80;
const ROOT_PATH = "/";
const NO_PART = "";
const AUTHORITY_SEPARATOR = ":";

export interface BackendAddress {
    host: string;
    port: number;
}

// Pelo menos um backend: sem nenhum, o frevo não é um proxy, e atende as rotas da própria aplicação.
export type BackendList = NonEmptyArray<BackendAddress>;

// Zero configuração: "3000", "localhost:3000" e "http://localhost:3000" apontam para o mesmo backend.
export function parseBackendAddress(text: string): Result<BackendAddress, LocalizedText> {
    const url = URL.parse(withScheme(text.trim()));
    if (url === null) {
        return fail(PROXY_MESSAGES.invalidBackendAddress(text));
    }
    if (url.protocol !== HTTP_PROTOCOL) {
        return fail(PROXY_MESSAGES.unsupportedScheme(text));
    }
    // Reescrita de caminho é outro recurso: aqui um caminho seria ignorado em silêncio.
    if (!isBareOrigin(url)) {
        return fail(PROXY_MESSAGES.backendWithPath(text));
    }

    return succeed({ host: url.hostname, port: url.port === NO_PART ? DEFAULT_HTTP_PORT : Number(url.port) });
}

// RFC 9110 §7.2: o mesmo formato do Host, que é como o backend se apresenta.
export function serializeAuthority(backend: BackendAddress): string {
    return backend.host + AUTHORITY_SEPARATOR + backend.port;
}

// Sem o esquema, o URL leria "localhost:3000" como o esquema "localhost:"; e só a porta seria lida como um IP.
function withScheme(text: string): string {
    if (PORT_ONLY_PATTERN.test(text)) {
        return `${HTTP_SCHEME}${SCHEME_SEPARATOR}${DEFAULT_HOST}${AUTHORITY_SEPARATOR}${text}`;
    }

    return text.includes(SCHEME_SEPARATOR) ? text : HTTP_SCHEME + SCHEME_SEPARATOR + text;
}

function isBareOrigin(url: URL): boolean {
    return url.pathname === ROOT_PATH && url.search === NO_PART && url.hash === NO_PART && url.username === NO_PART;
}
