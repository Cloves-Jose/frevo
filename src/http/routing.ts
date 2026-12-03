import { HEADER, LF, METHOD } from "./constants.js";
import type { HttpRequest } from "./request.js";
import type { HttpResponse } from "./response.js";
import { STATUS_CODE } from "./status.js";
import { splitPathSegments } from "./target.js";

const PARAM_PREFIX = ":";
const WILDCARD = "*";
const LAST_INDEX = -1;
const EMPTY_SEGMENT = "";
const ALLOW_SEPARATOR = ", ";
const NO_MATCHES = 0;

export type RouteParams = ReadonlyMap<string, string>;
export type RouteHandler = (request: HttpRequest, params: RouteParams) => HttpResponse | Promise<HttpResponse>;
export type Router = (request: HttpRequest) => Promise<HttpResponse>;

export interface Route {
    method: string;
    path: string;
    handle: RouteHandler;
}

interface CompiledRoute extends Route {
    patternSegments: string[];
}

interface RouteMatch {
    route: CompiledRoute;
    params: RouteParams;
}

// As rotas são testadas na ordem em que foram declaradas: quando duas casam com o mesmo caminho, vence a primeira.
export function createRouter(routes: readonly Route[]): Router {
    const compiledRoutes = routes.map(compileRoute);
    return async (request) => dispatch(compiledRoutes, request);
}

function compileRoute(route: Route): CompiledRoute {
    return { ...route, patternSegments: splitPathSegments(route.path) };
}

function dispatch(routes: CompiledRoute[], request: HttpRequest): HttpResponse | Promise<HttpResponse> {
    const matches = findMatches(routes, request.pathSegments);
    if (matches.length === NO_MATCHES) {
        return notFound(request);
    }

    const match = matches.find(({ route }) => acceptedMethods(route).includes(request.method));
    if (match === undefined) {
        return methodNotAllowed(request, matches);
    }

    return match.route.handle(request, match.params);
}

function findMatches(routes: CompiledRoute[], pathSegments: string[]): RouteMatch[] {
    return routes.flatMap((route) => {
        const params = matchSegments(route.patternSegments, pathSegments);
        return params === undefined ? [] : [{ route, params }];
    });
}

function matchSegments(patternSegments: string[], pathSegments: string[]): RouteParams | undefined {
    if (!lengthMatches(patternSegments, pathSegments)) {
        return undefined;
    }

    const params = new Map<string, string>();
    for (const [index, patternSegment] of patternSegments.entries()) {
        const pathSegment = pathSegments[index] ?? EMPTY_SEGMENT;
        if (patternSegment === WILDCARD) {
            return params;
        }
        if (!segmentMatches(patternSegment, pathSegment)) {
            return undefined;
        }
        if (isParam(patternSegment)) {
            params.set(patternSegment.slice(PARAM_PREFIX.length), pathSegment);
        }
    }

    return params;
}

// Um "*" no fim do padrão casa com um ou mais segmentos restantes; sem ele, os tamanhos precisam ser iguais.
function lengthMatches(patternSegments: string[], pathSegments: string[]): boolean {
    if (patternSegments.at(LAST_INDEX) !== WILDCARD) {
        return patternSegments.length === pathSegments.length;
    }

    return pathSegments.length >= patternSegments.length;
}

// Um parâmetro casa com qualquer segmento não vazio; um literal, só com ele mesmo.
function segmentMatches(patternSegment: string, pathSegment: string): boolean {
    return isParam(patternSegment) ? pathSegment !== EMPTY_SEGMENT : patternSegment === pathSegment;
}

function isParam(patternSegment: string): boolean {
    return patternSegment.startsWith(PARAM_PREFIX);
}

// RFC 9110 §9.3.2: toda rota GET também atende HEAD, com a mesma resposta sem o corpo.
function acceptedMethods(route: Route): string[] {
    return route.method === METHOD.GET ? [METHOD.GET, METHOD.HEAD] : [route.method];
}

function notFound(request: HttpRequest): HttpResponse {
    return { status: STATUS_CODE.NOT_FOUND, body: `Rota não encontrada: ${request.target}${LF}` };
}

// RFC 9110 §15.5.6: o 405 precisa informar no Allow quais métodos o recurso aceita.
function methodNotAllowed(request: HttpRequest, matches: RouteMatch[]): HttpResponse {
    const allowedMethods = new Set(matches.flatMap(({ route }) => acceptedMethods(route)));
    const allow = [...allowedMethods].join(ALLOW_SEPARATOR);

    return {
        status: STATUS_CODE.METHOD_NOT_ALLOWED,
        body: `Método ${request.method} não permitido em ${request.target}; use: ${allow}${LF}`,
        headers: new Map([[HEADER.ALLOW, allow]]),
    };
}
