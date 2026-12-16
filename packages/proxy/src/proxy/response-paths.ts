import { HEADER } from "../http/constants.js";
import type { FieldValue } from "../http/fields.js";
import type { RequestHandler } from "../http/handler.js";
import type { HandlerResponse } from "../http/response.js";
import { mapPath, reverseMapping, ROOT_PREFIX, type PathMapping } from "./path-mapping.js";
import { startsWithPrefix } from "./path-prefix.js";

// O esquema e a autoridade de uma URL absoluta, e o que vem depois.
const ABSOLUTE_URL_PATTERN = /^(https?:\/\/([^/?#]+))(.*)$/i;
// "//host" aponta para outro servidor, e os navegadores leem a barra invertida como barra.
const NETWORK_PATH_PATTERN = /^[/\\]{2,}/;
const COOKIE_PATH_PATTERN = /(;\s*path\s*=\s*)([^;]*)/gi;

// O que muda na resposta: do caminho que o backend conhece para o que o cliente pediu.
interface ResponsePaths {
    mapping: PathMapping;
    // Os endereços que, num Location, são do próprio backend: o dele e o Host que o cliente usou.
    clientHost: string | undefined;
    backend: string | undefined;
}

// O inverso da troca feita na requisição. Sem isso, um redirecionamento para "/v1/login" levaria o navegador a um caminho
// que não é desta rota, e um cookie com Path=/v1 nunca voltaria. O corpo não é reescrito.
export function restoreResponsePaths(handle: RequestHandler, requestMapping: PathMapping): RequestHandler {
    const mapping = reverseMapping(requestMapping);
    return async (request, connection) => {
        const response = await handle(request, connection);
        return withClientPaths(response, { mapping, clientHost: request.headers.get(HEADER.HOST), backend: response.report?.backend });
    };
}

function withClientPaths<Response extends HandlerResponse>(response: Response, paths: ResponsePaths): Response {
    const { headers } = response;
    return headers === undefined ? response : { ...response, headers: rewriteFields(headers, paths) };
}

function rewriteFields(headers: ReadonlyMap<string, FieldValue>, paths: ResponsePaths): Map<string, FieldValue> {
    const rewritten = new Map(headers);
    rewriteField(rewritten, HEADER.LOCATION, (location) => rewriteLocation(location, paths));
    rewriteField(rewritten, HEADER.SET_COOKIE, (cookie) => rewriteCookiePath(cookie, paths.mapping));
    return rewritten;
}

function rewriteField(headers: Map<string, FieldValue>, name: string, rewrite: (value: string) => string): void {
    const value = headers.get(name);
    if (value !== undefined) {
        headers.set(name, typeof value === "string" ? rewrite(value) : value.map(rewrite));
    }
}

// Um endereço de fora segue como está. O do próprio backend, que o navegador não deveria procurar direto, vira só o caminho.
function rewriteLocation(location: string, paths: ResponsePaths): string {
    const [, origin, authority, path] = ABSOLUTE_URL_PATTERN.exec(location) ?? [];
    if (origin === undefined || authority === undefined) {
        return NETWORK_PATH_PATTERN.test(location) ? location : mapLocationPath(location, paths.mapping);
    }

    const clientPath = mapLocationPath(path || ROOT_PREFIX, paths.mapping);
    if (isSameAuthority(authority, paths.clientHost)) {
        return origin + clientPath;
    }
    return isSameAuthority(authority, paths.backend) ? clientPath : location;
}

function isSameAuthority(authority: string, other: string | undefined): boolean {
    return authority.toLowerCase() === other?.toLowerCase();
}

// Tirar o prefixo de "/v1//exemplo.com" deixaria "//exemplo.com", um redirecionamento para outro site.
function mapLocationPath(path: string, mapping: PathMapping): string {
    return mapToClient(path, mapping).replace(NETWORK_PATH_PATTERN, ROOT_PREFIX);
}

// RFC 6265 §5.1.4: Path=/ já vale para qualquer caminho, inclusive o da rota. Estreitá-lo quebraria o cookie de sessão de
// um serviço de login, que os outros também leem.
function rewriteCookiePath(cookie: string, mapping: PathMapping): string {
    return cookie.replace(COOKIE_PATH_PATTERN, (_attribute, name: string, value: string) => {
        const path = value.trim();
        return name + (path === ROOT_PREFIX ? path : mapToClient(path, mapping));
    });
}

// Com o prefixo removido, o backend que lê o X-Forwarded-Prefix já responde com o caminho do cliente.
function mapToClient(path: string, mapping: PathMapping): string {
    const isAlreadyClientPath = mapping.from === ROOT_PREFIX && startsWithPrefix(path, mapping.to);
    return isAlreadyClientPath ? path : mapPath(path, mapping);
}
