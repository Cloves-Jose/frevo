import { RESPONSE_ORIGIN, type InjectedChaos, type Locale, type SimulatedFault } from "@frevo/events";
import { HEADER } from "../http/constants.js";
import type { RequestHandler } from "../http/handler.js";
import type { HttpRequest } from "../http/request.js";
import type { HandlerResponse, ResponseReport } from "../http/response.js";
import { optionalField } from "../shared/optional-field.js";
import { SYSTEM_RANDOM, type Random } from "../shared/random.js";
import { TIMER_WAIT } from "../shared/wait.js";
import type { ChaosSettings, FaultRates, SimulatedLatency } from "./chaos-settings.js";
import { canSuffer, drawFault, injectFault, isBackendAnswer, type FaultEnvironment } from "./fault-injection.js";

// O que o chaos tira de fora: o acaso, a espera e o idioma das explicações.
export interface ChaosEnvironment extends FaultEnvironment {
    random: Random;
}
export function chaosEnvironmentIn(locale: Locale): ChaosEnvironment {
    return { random: SYSTEM_RANDOM, wait: TIMER_WAIT, locale };
}

// Quem responde neste modo, se o handler não disser.
const PROXY_REPORT: ResponseReport = { origin: RESPONSE_ORIGIN.PROXY };
const NO_INJECTED_CHAOS: InjectedChaos = {};
const PART_SEPARATOR = ", ";

// Escolhido na partida, como o limite de requisições: o que não foi pedido não envolve o handler. A latência por fora,
// porque ela também atrasa a resposta que falhou.
export function applyChaos(handle: RequestHandler, { latency, faults }: ChaosSettings, environment: ChaosEnvironment): RequestHandler {
    const failing = faults === undefined ? handle : failResponses(handle, faults, environment);
    return latency === undefined ? failing : delayRequests(failing, latency, environment);
}

// A espera vem antes do handler, como se a requisição ainda estivesse a caminho do frevo: os tempos do backend, medidos
// depois dela, continuam os verdadeiros. A ida e a volta da rede viram uma espera só.
function delayRequests(handle: RequestHandler, latency: SimulatedLatency, { random, wait }: ChaosEnvironment): RequestHandler {
    return async (request, client) => {
        const latencyMs = drawLatency(latency, random);
        await wait(latencyMs);
        return markAsChaos(await handle(request, client), { latencyMs });
    };
}

// O random vai de 0 a 1, e o desvio, de -jitter a +jitter.
function drawLatency({ latencyMs, jitterMs }: SimulatedLatency, random: Random): number {
    return Math.round(latencyMs + (random() * 2 - 1) * jitterMs);
}

// A falha vem depois da resposta do backend, que atendeu a requisição de verdade: um POST que "falhou" aqui pode ter
// sido gravado, e é esse o caso que um cliente que tenta de novo precisa tratar.
function failResponses(handle: RequestHandler, rates: FaultRates, environment: ChaosEnvironment): RequestHandler {
    return async (request, client) => {
        const response = await handle(request, client);
        const fault = drawFault(rates, environment.random);
        return fault === undefined ? response : failResponse(response, { fault, request, environment });
    };
}

interface FaultToInject {
    fault: SimulatedFault;
    request: HttpRequest;
    environment: FaultEnvironment;
}

function failResponse(response: HandlerResponse, { fault, request, environment }: FaultToInject): HandlerResponse {
    if (!isBackendAnswer(response) || !canSuffer(fault, response, request)) {
        return response;
    }
    return markAsChaos(injectFault(fault, response, environment), { fault });
}

// Toda resposta que passou pelo chaos se identifica, no cabeçalho e no relato ao registro do tráfego: ninguém deve
// procurar no próprio backend um problema que o frevo inventou.
function markAsChaos<Response extends HandlerResponse>(response: Response, added: InjectedChaos): Response {
    const report = response.report ?? PROXY_REPORT;
    const chaos = { ...(report.chaos ?? NO_INJECTED_CHAOS), ...added };
    const headers = new Map([...(response.headers ?? []), [HEADER.X_FREVO_CHAOS, serializeChaos(chaos)]]);
    return { ...response, headers, report: { ...report, chaos } };
}

// "latency=187ms, fault=drop"
function serializeChaos({ latencyMs, fault }: InjectedChaos): string {
    const parts = { ...optionalField("latency", latencyMs === undefined ? undefined : `${latencyMs}ms`), ...optionalField("fault", fault) };
    return Object.entries(parts).map(([name, value]) => `${name}=${value}`).join(PART_SEPARATOR);
}
