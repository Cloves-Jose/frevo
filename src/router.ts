import { LF } from "./http/constants.js";
import type { HttpRequest } from "./http/request.js";
import type { HttpResponse } from "./http/response.js";
import { STATUS_CODE } from "./http/status.js";

const ROUTE_PATH = {
    ROOT: "/",
    HEALTH: "/health",
} as const;

const WELCOME_MESSAGE = "Olá, frevo" + LF;
const HEALTHY_MESSAGE = "ok" + LF;

export function route(request: HttpRequest): HttpResponse {
    switch (request.target) {
        case ROUTE_PATH.ROOT:
            return { status: STATUS_CODE.OK, body: WELCOME_MESSAGE };
        case ROUTE_PATH.HEALTH:
            return { status: STATUS_CODE.OK, body: HEALTHY_MESSAGE };
        default:
            return { status: STATUS_CODE.NOT_FOUND, body: `Rota não encontrada: ${request.target}${LF}` };
    }
}
