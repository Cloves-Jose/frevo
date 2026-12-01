import { LF, METHOD } from "./http/constants.js";
import type { HttpRequest } from "./http/request.js";
import type { HttpResponse } from "./http/response.js";
import { createRouter, type RouteParams } from "./http/routing.js";
import { STATUS_CODE } from "./http/status.js";

const NAME_PARAM = "name";
const LANGUAGE_QUERY = "lang";
const DEFAULT_GREETING = "Olá";
const GREETINGS: ReadonlyMap<string, string> = new Map([
    ["pt", DEFAULT_GREETING],
    ["en", "Hello"],
    ["es", "Hola"],
]);

const ROUTE_PATH = {
    ROOT: "/",
    HEALTH: "/health",
    GREET: `/greet/:${NAME_PARAM}`,
    ECHO: "/echo",
} as const;

const WELCOME_MESSAGE = "Olá, frevo" + LF;
const HEALTHY_MESSAGE = "ok" + LF;

export const route = createRouter([
    { method: METHOD.GET, path: ROUTE_PATH.ROOT, handle: () => ok(WELCOME_MESSAGE) },
    { method: METHOD.GET, path: ROUTE_PATH.HEALTH, handle: () => ok(HEALTHY_MESSAGE) },
    { method: METHOD.GET, path: ROUTE_PATH.GREET, handle: greet },
    { method: METHOD.POST, path: ROUTE_PATH.ECHO, handle: echo },
]);

function ok(body: string): HttpResponse {
    return { status: STATUS_CODE.OK, body };
}

function greet(request: HttpRequest, params: RouteParams): HttpResponse {
    const name = params.get(NAME_PARAM) ?? "";
    const language = request.query.get(LANGUAGE_QUERY) ?? "";
    const greeting = GREETINGS.get(language) ?? DEFAULT_GREETING;

    return ok(`${greeting}, ${name}${LF}`);
}

function echo(request: HttpRequest): HttpResponse {
    return ok(request.body.toString());
}
