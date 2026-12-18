import { DASHBOARD_API_SEGMENT, type Locale } from "@frevo/events";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { CACHE_DIRECTIVE, HEADER, LF, METHOD } from "../http/constants.js";
import type { HttpResponse } from "../http/response.js";
import type { Route } from "../http/routing.js";
import { STATUS_CODE } from "../http/status.js";
import { buildFileNotFound, findFileInside } from "../static/static-files.js";
import { DASHBOARD_MESSAGES } from "./messages.js";

// O build do painel, que o npm run build da raiz grava em packages/proxy/dashboard-ui. O src/dashboard e o
// dist/dashboard ficam na mesma profundidade, e o caminho vale tanto pela fonte quanto compilado.
export const DASHBOARD_UI_DIRECTORY = fileURLToPath(new URL("../../dashboard-ui/", import.meta.url));

// Onde está o build do painel, e em que idioma explicar a falta dele ou de um arquivo.
export interface DashboardUiOptions {
    uiDirectory: string;
    locale: Locale;
}

const PAGE_FILE = "index.html";
const PAGE_PATH = "/";
const FILES_PATH = "/*";
const NO_EXTENSION = "";

// A página mostra os cabeçalhos como chegaram, inclusive Authorization: ela só carrega scripts, estilos e conexões
// da própria origem, e nenhum outro site a embute num iframe (clickjacking).
const CONTENT_SECURITY_POLICY = "default-src 'self'; frame-ancestors 'none'";

// Sem cache que dure: um build novo nunca aparece velho, e revalidar no localhost não custa nada.
const UI_HEADERS: ReadonlyMap<string, string> = new Map([
    [HEADER.CONTENT_SECURITY_POLICY, CONTENT_SECURITY_POLICY],
    [HEADER.CACHE_CONTROL, CACHE_DIRECTIVE.NO_CACHE],
]);

// Declaradas depois das rotas da API: a primeira rota que casa vence, e um caminho da API nunca chega aos arquivos.
export function createDashboardUiRoutes(options: DashboardUiOptions): Route[] {
    return [
        { method: METHOD.GET, path: PAGE_PATH, handle: () => serveDashboardPage(options) },
        { method: METHOD.GET, path: FILES_PATH, handle: (request) => serveDashboardFile(options, request.pathSegments) },
    ];
}

export function isDashboardUiBuilt(directory: string): boolean {
    return existsSync(path.join(directory, PAGE_FILE));
}

// Sem a página, o painel não foi compilado: quem abriu a porta no navegador recebe o que fazer, e não um 404.
async function serveDashboardPage({ uiDirectory, locale }: DashboardUiOptions): Promise<HttpResponse> {
    const page = await findFileInside(uiDirectory, [PAGE_FILE]);
    return page === undefined ? buildUnbuiltPage(locale) : withUiHeaders(page);
}

function buildUnbuiltPage(locale: Locale): HttpResponse {
    return { status: STATUS_CODE.SERVICE_UNAVAILABLE, body: DASHBOARD_MESSAGES.apiWithoutUi[locale] + LF };
}

async function serveDashboardFile(options: DashboardUiOptions, segments: readonly string[]): Promise<HttpResponse> {
    const file = await findFileInside(options.uiDirectory, segments);
    if (file === undefined && isScreenPath(segments)) {
        return serveDashboardPage(options);
    }
    return withUiHeaders(file ?? buildFileNotFound(options.locale));
}

// O endereço de uma tela do painel (/trafego/42), que o navegador pede ao recarregar a página ou abrir um link: ele
// recebe a página, e o roteador, no navegador, decide a tela. Um arquivo que falta (/assets/x.js) e um caminho
// desconhecido da API continuam 404, para nenhum dos dois virar uma página HTML.
function isScreenPath(segments: readonly string[]): boolean {
    const lastSegment = segments.at(-1) ?? "";
    return segments[0] !== DASHBOARD_API_SEGMENT && path.extname(lastSegment) === NO_EXTENSION;
}

function withUiHeaders(response: HttpResponse): HttpResponse {
    return { ...response, headers: new Map([...(response.headers ?? []), ...UI_HEADERS]) };
}
