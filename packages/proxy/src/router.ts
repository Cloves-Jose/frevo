import type { Locale } from "@frevo/events";
import { fileURLToPath } from "node:url";
import { HEADER, LF, METHOD } from "./http/constants.js";
import type { HttpRequest } from "./http/request.js";
import type { HttpResponse, ResponseBody } from "./http/response.js";
import { createRouter, type RouteParams, type Router } from "./http/routing.js";
import { STATUS_CODE } from "./http/status.js";
import { serveStaticFiles } from "./static/static-files.js";

const NAME_PARAM = "name";
const LANGUAGE_QUERY = "lang";
const DEFAULT_GREETING = "Olá";
const GREETINGS: ReadonlyMap<string, string> = new Map([
    ["pt", DEFAULT_GREETING],
    ["en", "Hello"],
    ["es", "Hola"],
]);
const OCTET_STREAM = "application/octet-stream";
// Relativo a este arquivo, e não ao diretório de onde o processo foi iniciado: vale para src/ e para dist/.
const PUBLIC_DIRECTORY = fileURLToPath(new URL("../public", import.meta.url));
const STATIC_MOUNT_PATH = "/static";

const ROUTE_PATH = {
    ROOT: "/",
    HEALTH: "/health",
    GREET: `/greet/:${NAME_PARAM}`,
    ECHO: "/echo",
    STATIC: `${STATIC_MOUNT_PATH}/*`,
} as const;

const WELCOME_MESSAGE = "Olá, frevo" + LF;
const HEALTHY_MESSAGE = "ok" + LF;

// O idioma é o dos erros (404 e 405); a saudação faz parte do exemplo e tem o próprio parâmetro.
export function createApplicationRouter(locale: Locale): Router {
    const serveStatic = serveStaticFiles({ rootDirectory: PUBLIC_DIRECTORY, mountPath: STATIC_MOUNT_PATH, locale });
    const routes = [
        { method: METHOD.GET, path: ROUTE_PATH.ROOT, handle: () => buildOkResponse(WELCOME_MESSAGE) },
        { method: METHOD.GET, path: ROUTE_PATH.HEALTH, handle: () => buildOkResponse(HEALTHY_MESSAGE) },
        { method: METHOD.GET, path: ROUTE_PATH.GREET, handle: greet },
        { method: METHOD.POST, path: ROUTE_PATH.ECHO, handle: echo },
        { method: METHOD.GET, path: ROUTE_PATH.STATIC, handle: serveStatic },
    ];
    return createRouter(routes, locale);
}

function buildOkResponse(body: ResponseBody): HttpResponse {
    return { status: STATUS_CODE.OK, body };
}

function greet(request: HttpRequest, params: RouteParams): HttpResponse {
    const name = params.get(NAME_PARAM) ?? "";
    const language = request.query.get(LANGUAGE_QUERY) ?? "";
    const greeting = GREETINGS.get(language) ?? DEFAULT_GREETING;

    return buildOkResponse(`${greeting}, ${name}${LF}`);
}

// Devolve os bytes como chegaram, sem passar por string: um corpo binário sairia corrompido numa conversão para UTF-8.
function echo(request: HttpRequest): HttpResponse {
    const contentType = request.headers.get(HEADER.CONTENT_TYPE) ?? OCTET_STREAM;
    return { ...buildOkResponse(request.body), headers: new Map([[HEADER.CONTENT_TYPE, contentType]]) };
}
