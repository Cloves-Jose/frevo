import type net from "node:net";
import { HEADER, LF } from "../http/constants.js";
import type { RequestHandler } from "../http/handler.js";
import { decodeForMessage } from "../http/received-text.js";
import type { HttpRequest } from "../http/request.js";
import type { HttpResponse } from "../http/response.js";
import { STATUS_CODE } from "../http/status.js";
import { createHttpServer } from "../server.js";
import { createDashboardRoutes, DEFAULT_DASHBOARD_ROUTES_OPTIONS } from "./dashboard-routes.js";
import type { TrafficHub } from "./traffic-hub.js";

// Decisão do dashboard: uma porta própria, separada da do proxy, para não tomar rotas da aplicação.
export const DASHBOARD_PORT = 8081;
// Só a própria máquina: os eventos levam os cabeçalhos como chegaram, inclusive Authorization e Cookie.
const LOOPBACK_ADDRESS = "127.0.0.1";
// O nome pedido no Host, com a porta opcional. RFC 3986 §3.2.2: o nome não diferencia maiúsculas de minúsculas.
const LOCAL_HOST_PATTERN = /^(?:localhost|127\.0\.0\.1)(?::\d+)?$/i;
const MISSING_HOST = "(nenhum)";

export function createDashboardHandler(hub: TrafficHub, options = DEFAULT_DASHBOARD_ROUTES_OPTIONS): RequestHandler {
    return acceptOnlyLocalHosts(createDashboardRoutes(hub, options));
}

// Se a porta estiver ocupada, o frevo continua atendendo como proxy, só sem o painel.
export function startDashboard(hub: TrafficHub, port = DASHBOARD_PORT): net.Server {
    const server = createHttpServer(createDashboardHandler(hub));
    server.on("error", (error) => console.error(`O dashboard não subiu na porta ${port} (${error.message}); o frevo continua sem ele`));
    server.listen(port, LOOPBACK_ADDRESS, () => console.log(`Dashboard em http://${LOOPBACK_ADDRESS}:${port}`));
    return server;
}

// Ouvir só no endereço local não basta: num ataque de DNS rebinding, uma página de outro site faz o navegador chamar
// 127.0.0.1 com o nome do site no Host, e lê a resposta como se fosse dela. Recusar outros nomes no Host impede isso.
function acceptOnlyLocalHosts(handle: RequestHandler): RequestHandler {
    return async (request, connection) => (isLocalHost(request) ? handle(request, connection) : buildForbidden(request));
}

function isLocalHost(request: HttpRequest): boolean {
    return LOCAL_HOST_PATTERN.test(request.headers.get(HEADER.HOST) ?? "");
}

function buildForbidden(request: HttpRequest): HttpResponse {
    const host = decodeForMessage(request.headers.get(HEADER.HOST) ?? MISSING_HOST);
    return {
        status: STATUS_CODE.FORBIDDEN,
        body: `O dashboard só atende pelo endereço local (localhost ou ${LOOPBACK_ADDRESS}); Host recebido: ${host}${LF}`,
    };
}
