import { RESPONSE_ORIGIN, type InjectedChaos } from "@frevo/events";
import { HEADER } from "../http/constants.js";
import type { RequestHandler } from "../http/handler.js";
import type { HandlerResponse, ResponseReport } from "../http/response.js";
import { SYSTEM_RANDOM, type Random } from "../shared/random.js";
import { TIMER_WAIT, type Wait } from "../shared/wait.js";
import type { ChaosSettings, SimulatedLatency } from "./chaos-settings.js";

// O que o chaos tira de fora: o acaso e a espera.
export interface ChaosEnvironment {
    random: Random;
    wait: Wait;
}

const SYSTEM_ENVIRONMENT: ChaosEnvironment = { random: SYSTEM_RANDOM, wait: TIMER_WAIT };
// Quem responde neste modo, se o handler não disser.
const PROXY_REPORT: ResponseReport = { origin: RESPONSE_ORIGIN.PROXY };

// Escolhido na partida, como o limite de requisições: sem latência pedida, o handler segue o mesmo.
export function applyChaos(handle: RequestHandler, { latency }: ChaosSettings, environment = SYSTEM_ENVIRONMENT): RequestHandler {
    return latency === undefined ? handle : delayRequests(handle, latency, environment);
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

// Toda resposta que passou pelo chaos se identifica, no cabeçalho e no relato ao registro do tráfego: ninguém deve
// procurar no próprio backend um atraso que o frevo inventou.
function markAsChaos<Response extends HandlerResponse>(response: Response, chaos: InjectedChaos): Response {
    const headers = new Map([...(response.headers ?? []), [HEADER.X_FREVO_CHAOS, serializeChaos(chaos)]]);
    return { ...response, headers, report: { ...(response.report ?? PROXY_REPORT), chaos } };
}

// Na mesma forma do --chaos: "latency=187ms".
function serializeChaos({ latencyMs }: InjectedChaos): string {
    return `latency=${latencyMs}ms`;
}
