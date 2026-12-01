import { LF } from "./http/constants.js";
import type { HttpRequest } from "./http/request.js";
import { buildResponse } from "./http/response.js";
import { STATUS_CODE } from "./http/status.js";

const ROUTE_PATH = {
    ROOT: "/",
    HEALTH: "/health",
} as const;

const WELCOME_MESSAGE = "Olá, frevo" + LF;
const HEALTHY_MESSAGE = "ok" + LF;

export function route(request: HttpRequest): string {
    switch (request.target) {
        case ROUTE_PATH.ROOT:
            return buildResponse(STATUS_CODE.OK, WELCOME_MESSAGE);
        case ROUTE_PATH.HEALTH:
            return buildResponse(STATUS_CODE.OK, HEALTHY_MESSAGE);
        default:
            return buildResponse(STATUS_CODE.NOT_FOUND, `Rota não encontrada: ${request.target}${LF}`);
    }
}
