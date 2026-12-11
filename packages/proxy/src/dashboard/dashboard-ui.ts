import { DASHBOARD_API_SEGMENT } from "@frevo/events";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { CACHE_DIRECTIVE, HEADER, LF, METHOD } from "../http/constants.js";
import type { HttpResponse } from "../http/response.js";
import type { Route } from "../http/routing.js";
import { STATUS_CODE } from "../http/status.js";
import { isFileNotFound, serveFileInside } from "../static/static-files.js";

// O build do painel, que o npm run build da raiz grava em packages/proxy/dashboard-ui. O src/dashboard e o
// dist/dashboard ficam na mesma profundidade, e o caminho vale tanto pela fonte quanto compilado.
export const DASHBOARD_UI_DIRECTORY = fileURLToPath(new URL("../../dashboard-ui/", import.meta.url));

export const DASHBOARD_UI_MISSING_HINT =
    "o painel não foi compilado: rode npm run build, ou npm run dev:dashboard e abra http://localhost:5173";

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

const UNBUILT_PAGE: HttpResponse = {
    status: STATUS_CODE.SERVICE_UNAVAILABLE,
    body: `A API do dashboard está no ar, mas ${DASHBOARD_UI_MISSING_HINT}.${LF}`,
};

// Declaradas depois das rotas da API: a primeira rota que casa vence, e um caminho da API nunca chega aos arquivos.
export function createDashboardUiRoutes(directory: string): Route[] {
    return [
        { method: METHOD.GET, path: PAGE_PATH, handle: () => serveDashboardPage(directory) },
        { method: METHOD.GET, path: FILES_PATH, handle: (request) => serveDashboardFile(directory, request.pathSegments) },
    ];
}

export function isDashboardUiBuilt(directory: string): boolean {
    return existsSync(path.join(directory, PAGE_FILE));
}

// Sem a página, o painel não foi compilado: quem abriu a porta no navegador recebe o que fazer, e não um 404.
async function serveDashboardPage(directory: string): Promise<HttpResponse> {
    const page = await serveFileInside(directory, [PAGE_FILE]);
    return isFileNotFound(page) ? UNBUILT_PAGE : withUiHeaders(page);
}

async function serveDashboardFile(directory: string, segments: readonly string[]): Promise<HttpResponse> {
    const file = await serveFileInside(directory, segments);
    if (isFileNotFound(file) && isScreenPath(segments)) return serveDashboardPage(directory);
    return withUiHeaders(file);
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
