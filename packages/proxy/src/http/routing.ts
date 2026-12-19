import type { Locale } from "@frevo/events";
import type { LocalizedText } from "../shared/localized-text.js";
import { HEADER, LF, METHOD } from "./constants.js";
import { HTTP_MESSAGES } from "./messages.js";
import { decodeForMessage } from "./received-text.js";
import type { HttpRequest } from "./request.js";
import type { HttpResponse } from "./response.js";
import { STATUS_CODE } from "./status.js";
import { decodePathSegments, EMPTY_SEGMENT, splitPathSegments } from "./target.js";

const PARAM_PREFIX = ":";
const WILDCARD = "*";
const LAST_INDEX = -1;
const ALLOW_SEPARATOR = ", ";
const NO_MATCHES = 0;

export type RouteParams = ReadonlyMap<string, string>;

// A requisição com o caminho já dividido e decodificado.
export interface RoutedRequest extends HttpRequest {
    pathSegments: string[];
}

export type RouteHandler = (request: RoutedRequest, params: RouteParams) => HttpResponse | Promise<HttpResponse>;
// As rotas da aplicação não usam os dados da conexão: o roteador ignora esse argumento e continua servindo
// onde se espera um RequestHandler.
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
export function createRouter(routes: readonly Route[], locale: Locale): Router {
    const compiledRoutes = routes.map(compileRoute);
    return async (request) => {
        const segments = decodePathSegments(request.path);
        return segments.ok ? dispatch(compiledRoutes, { ...request, pathSegments: segments.value }, locale) : buildBadPath(segments.error, locale);
    };
}

function compileRoute(route: Route): CompiledRoute {
    return { ...route, patternSegments: splitPathSegments(route.path) };
}

function dispatch(routes: CompiledRoute[], request: RoutedRequest, locale: Locale): HttpResponse | Promise<HttpResponse> {
    const matches = findMatches(routes, request.pathSegments);
    if (matches.length === NO_MATCHES) {
        return buildNotFound(request, locale);
    }

    const match = matches.find(({ route }) => acceptsMethod(route, request.method));
    if (match === undefined) {
        return buildMethodNotAllowed(request, listAllowedMethods(matches), locale);
    }

    return match.route.handle(request, match.params);
}

function findMatches(routes: CompiledRoute[], pathSegments: string[]): RouteMatch[] {
    return routes
        .filter((route) => matchesPath(route.patternSegments, pathSegments))
        .map((route) => ({ route, params: extractParams(route.patternSegments, pathSegments) }));
}

function matchesPath(patternSegments: string[], pathSegments: string[]): boolean {
    return lengthMatches(patternSegments, pathSegments) && fixedSegmentsMatch(patternSegments, pathSegments);
}

// Um "*" no fim do padrão casa com um ou mais segmentos restantes; sem ele, os tamanhos precisam ser iguais.
function lengthMatches(patternSegments: string[], pathSegments: string[]): boolean {
    if (endsWithWildcard(patternSegments)) {
        return pathSegments.length >= patternSegments.length;
    }

    return patternSegments.length === pathSegments.length;
}

// O curinga já foi resolvido na comparação dos tamanhos; daí em diante, só os segmentos fixos do padrão contam.
function fixedSegmentsMatch(patternSegments: string[], pathSegments: string[]): boolean {
    return dropWildcard(patternSegments).every((patternSegment, index) => segmentMatches(patternSegment, pathSegments[index] ?? EMPTY_SEGMENT));
}

function dropWildcard(patternSegments: string[]): string[] {
    return endsWithWildcard(patternSegments) ? patternSegments.slice(0, LAST_INDEX) : patternSegments;
}

function endsWithWildcard(patternSegments: string[]): boolean {
    return patternSegments.at(LAST_INDEX) === WILDCARD;
}

// Um parâmetro casa com qualquer segmento não vazio; um literal, só com ele mesmo.
function segmentMatches(patternSegment: string, pathSegment: string): boolean {
    return isParam(patternSegment) ? pathSegment !== EMPTY_SEGMENT : patternSegment === pathSegment;
}

function extractParams(patternSegments: string[], pathSegments: string[]): RouteParams {
    return new Map(patternSegments.flatMap((patternSegment, index) => (isParam(patternSegment) ? [buildParam(patternSegment, pathSegments[index])] : [])));
}

function buildParam(patternSegment: string, pathSegment = EMPTY_SEGMENT): [string, string] {
    return [patternSegment.slice(PARAM_PREFIX.length), pathSegment];
}

function isParam(patternSegment: string): boolean {
    return patternSegment.startsWith(PARAM_PREFIX);
}

function acceptsMethod(route: Route, method: string): boolean {
    return listAcceptedMethods(route).includes(method);
}

// RFC 9110 §9.3.2: toda rota GET também atende HEAD, com a mesma resposta sem o corpo.
function listAcceptedMethods(route: Route): string[] {
    return route.method === METHOD.GET ? [METHOD.GET, METHOD.HEAD] : [route.method];
}

function buildBadPath(explanation: LocalizedText, locale: Locale): HttpResponse {
    return { status: STATUS_CODE.BAD_REQUEST, body: explanation[locale] + LF };
}

function buildNotFound(request: HttpRequest, locale: Locale): HttpResponse {
    return { status: STATUS_CODE.NOT_FOUND, body: HTTP_MESSAGES.routeNotFound(decodeForMessage(request.target))[locale] + LF };
}

// RFC 9110 §15.5.6: o 405 precisa informar no Allow quais métodos o recurso aceita.
function buildMethodNotAllowed(request: HttpRequest, allow: string, locale: Locale): HttpResponse {
    const explanation = HTTP_MESSAGES.methodNotAllowed({ method: request.method, target: decodeForMessage(request.target), allow });
    return { status: STATUS_CODE.METHOD_NOT_ALLOWED, body: explanation[locale] + LF, headers: new Map([[HEADER.ALLOW, allow]]) };
}

function listAllowedMethods(matches: RouteMatch[]): string {
    const methods = new Set(matches.flatMap(({ route }) => listAcceptedMethods(route)));
    return [...methods].join(ALLOW_SEPARATOR);
}
