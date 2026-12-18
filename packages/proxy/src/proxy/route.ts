import type { LocalizedText } from "../shared/localized-text.js";
import { isNonEmpty, type NonEmptyArray } from "../shared/non-empty-array.js";
import { succeed, type Result } from "../shared/result.js";
import { serializeAuthority, type BackendAddress, type BackendList } from "./backend-address.js";
import type { BalancingStrategy } from "./load-balancer.js";
import { ROOT_PREFIX } from "./path-mapping.js";
import { parsePathPrefix, startsWithPrefix } from "./path-prefix.js";

// Um grupo de backends e o começo de caminho que ele atende.
export interface ProxyRoute {
    prefix: string;
    backends: BackendList;
    strategy: BalancingStrategy;
    // O que o backend recebe no lugar do prefixo; ausente quando o caminho segue como o cliente pediu.
    rewriteTo?: string;
}

export type RouteList = NonEmptyArray<ProxyRoute>;

export function parseRoutePrefix(text: string): Result<string, LocalizedText> {
    return text === ROOT_PREFIX ? succeed(ROOT_PREFIX) : parsePathPrefix(text);
}

// O prefixo mais longo primeiro: "/api/admin" vence "/api", sem depender da ordem em que a pessoa as escreveu.
export function sortBySpecificity(routes: RouteList): ProxyRoute[] {
    return [...routes].sort((one, other) => other.prefix.length - one.prefix.length);
}

// A raiz recebe o que as outras rotas não atenderem, e é a rota única de quem só usa o --target. Vale também para um alvo que não começa com "/", como o do "OPTIONS *".
export function matchesPrefix(target: string, prefix: string): boolean {
    return prefix === ROOT_PREFIX || startsWithPrefix(target, prefix);
}

// Cada backend uma vez, mesmo que atenda várias rotas: a saúde e a sonda são do endereço, e não da rota.
export function listBackends(routes: RouteList): BackendList {
    const byAuthority = new Map(routes.flatMap(({ backends }) => backends).map((backend) => [serializeAuthority(backend), backend]));
    const backends = [...byAuthority.values()];
    // Toda rota tem um backend, então a lista nunca é vazia; o isNonEmpty só prova isso ao TypeScript.
    return isNonEmpty(backends) ? backends : routes[0].backends;
}

export function listPrefixesServedBy(backend: BackendAddress, routes: RouteList): string[] {
    const authority = serializeAuthority(backend);
    return routes.filter(({ backends }) => backends.map(serializeAuthority).includes(authority)).map(({ prefix }) => prefix);
}
