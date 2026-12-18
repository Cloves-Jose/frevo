import { FAILED_HOP, PROXY_ERROR, RESPONSE_ORIGIN, SIMULATED_FAULT, type ExchangeError, type Locale, type SimulatedFault } from "@frevo/events";
import { HEADER, LF } from "../http/constants.js";
import type { HttpRequest } from "../http/request.js";
import { chooseWriteOptions } from "../http/response-writer.js";
import {
    discardResponse,
    hasKnownLength,
    isInMemoryBody,
    isProtocolSwitch,
    type HandlerResponse,
    type HttpResponse,
    type ResponseReport,
} from "../http/response.js";
import { STATUS_CODE } from "../http/status.js";
import { serializeGeneratedStatus } from "../proxy/proxy-status.js";
import type { Random } from "../shared/random.js";
import type { Wait } from "../shared/wait.js";
import { sendsBody } from "../traffic/recorded-message.js";
import type { FaultRates } from "./chaos-settings.js";
import { cutBody } from "./cut-body.js";
import { CHAOS_MESSAGES } from "./messages.js";

// Uma resposta que o backend deu de verdade, com o relato do proxy.
export type BackendAnswer = HttpResponse & { report: ResponseReport };

const FULL_PERCENT = 100;
const CORS_FIELD_PREFIX = "access-control-";
// O que as falhas usam além da resposta: a pausa antes do corte e o idioma da explicação.
export interface FaultEnvironment {
    wait: Wait;
    locale: Locale;
}

const FAULT_INJECTORS: Readonly<Record<SimulatedFault, (answer: BackendAnswer, environment: FaultEnvironment) => HttpResponse>> = {
    [SIMULATED_FAULT.ERROR]: replaceWithError,
    [SIMULATED_FAULT.DROP]: replaceWithDroppedConnection,
    [SIMULATED_FAULT.CUT]: cutAnswer,
};
const DROPPED_CONNECTION: ExchangeError = {
    type: PROXY_ERROR.CONNECTION_TERMINATED,
    origin: RESPONSE_ORIGIN.PROXY,
    hop: FAILED_HOP.FREVO_BACKEND,
    status: STATUS_CODE.BAD_GATEWAY,
};

// Só uma resposta do backend pode sofrer uma falha: um erro do próprio frevo já é uma falha, e um túnel não é uma
// resposta HTTP.
export function isBackendAnswer(response: HandlerResponse): response is BackendAnswer {
    return !isProtocolSwitch(response) && response.report?.origin === RESPONSE_ORIGIN.BACKEND;
}

// Um sorteio só para todas as falhas: com error=10 e drop=5, de 0 a 10 é um erro, de 10 a 15 uma queda, e o resto passa.
export function drawFault(rates: FaultRates, random: Random): SimulatedFault | undefined {
    let remaining = random() * FULL_PERCENT;
    return Object.values(SIMULATED_FAULT).find((fault) => (remaining -= rates[fault] ?? 0) < 0);
}

// Uma resposta sem corpo (a HEAD, um 204, um Content-Length zero) não tem meio onde ser cortada.
export function canSuffer(fault: SimulatedFault, answer: BackendAnswer, request: HttpRequest): boolean {
    return fault !== SIMULATED_FAULT.CUT || hasBodyToCut(answer, request);
}

export function injectFault(fault: SimulatedFault, answer: BackendAnswer, environment: FaultEnvironment): HttpResponse {
    return FAULT_INJECTORS[fault](answer, environment);
}

function hasBodyToCut(answer: BackendAnswer, request: HttpRequest): boolean {
    const { body } = answer;
    return sendsBody(answer, chooseWriteOptions(request)) && !isInMemoryBody(body) && !(hasKnownLength(body) && body.length === 0);
}

function cutAnswer(answer: BackendAnswer, { wait }: FaultEnvironment): HttpResponse {
    return isInMemoryBody(answer.body) ? answer : { ...answer, body: cutBody(answer.body, wait) };
}

// Da resposta verdadeira ficam o Proxy-Status, cujo received-status diz o que o backend respondeu, e os campos de CORS:
// sem eles, o navegador esconderia o 500 atrás de um bloqueio que o backend não provocaria.
function replaceWithError(answer: BackendAnswer, { locale }: FaultEnvironment): HttpResponse {
    discardResponse(answer);
    return {
        status: STATUS_CODE.INTERNAL_SERVER_ERROR,
        headers: new Map([...(answer.headers ?? [])].filter(([name]) => survivesError(name))),
        body: CHAOS_MESSAGES.simulatedError[locale] + LF,
        report: { ...answer.report, origin: RESPONSE_ORIGIN.PROXY },
    };
}

function survivesError(name: string): boolean {
    return name === HEADER.PROXY_STATUS || name.startsWith(CORS_FIELD_PREFIX);
}

function replaceWithDroppedConnection(answer: BackendAnswer, { locale }: FaultEnvironment): HttpResponse {
    discardResponse(answer);
    return {
        status: DROPPED_CONNECTION.status,
        headers: new Map([[HEADER.PROXY_STATUS, serializeGeneratedStatus({ error: PROXY_ERROR.CONNECTION_TERMINATED })]]),
        body: CHAOS_MESSAGES.simulatedDrop[locale] + LF,
        report: { ...answer.report, origin: RESPONSE_ORIGIN.PROXY, error: DROPPED_CONNECTION },
    };
}
