import { PATH_SEPARATOR, startsWithPrefix } from "./path-prefix.js";

// Atende qualquer caminho. Como destino de uma troca, tira o prefixo sem pôr outro no lugar.
export const ROOT_PREFIX = "/";

// A troca de um começo de caminho por outro: { from: "/api", to: "/v1" } leva "/api/users" a "/v1/users".
export interface PathMapping {
    from: string;
    to: string;
}

export function reverseMapping({ from, to }: PathMapping): PathMapping {
    return { from: to, to: from };
}

// Fora do prefixo, o caminho segue como está. Na raiz, só entra o que é caminho, e não o "*" do "OPTIONS *".
export function mapPath(path: string, { from, to }: PathMapping): string {
    const isMapped = from === ROOT_PREFIX ? path.startsWith(PATH_SEPARATOR) : startsWithPrefix(path, from);
    return isMapped ? joinPrefix(to, withoutPrefix(path, from)) : path;
}

function withoutPrefix(path: string, prefix: string): string {
    return prefix === ROOT_PREFIX ? path : path.slice(prefix.length);
}

// O que sobra sem o prefixo pode ser vazio ("/api") ou só a query ("/api?x=1"), e um caminho precisa começar com "/".
function joinPrefix(prefix: string, remainder: string): string {
    if (prefix !== ROOT_PREFIX) {
        return prefix + remainder;
    }
    return remainder.startsWith(PATH_SEPARATOR) ? remainder : PATH_SEPARATOR + remainder;
}
