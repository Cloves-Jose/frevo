import { FAILED_HOP, PROXY_ERROR, RESPONSE_ORIGIN } from "@frevo/events";
import { HEADER, LF } from "../http/constants.js";
import { scopeLoggerTo, type RequestHandler } from "../http/handler.js";
import type { HttpResponse, ResponseReport } from "../http/response.js";
import { STATUS_CODE } from "../http/status.js";
import { MONOTONIC_CLOCK, type Clock } from "../shared/clock.js";
import type { Logger } from "../shared/logger.js";
import { fail, succeed, type Result } from "../shared/result.js";
import { serializeGeneratedStatus } from "./proxy-status.js";
import { MS_PER_SECOND, TokenBucket, type RateLimit } from "./token-bucket.js";

// O período de cada unidade aceita no limite, em segundos.
const PERIOD_SECONDS = { s: 1, m: 60 } as const;
// Um número positivo de requisições, sem zeros à esquerda, por segundo ou por minuto: "10/s", "600/m".
const RATE_LIMIT_PATTERN = /^([1-9]\d{0,5})\/(s|m)$/;

type PeriodUnit = keyof typeof PERIOD_SECONDS;

// Para o registro do tráfego: a recusa é uma decisão do próprio proxy, e não uma falha no caminho até o backend.
const REQUEST_DENIED_REPORT: ResponseReport = {
    origin: RESPONSE_ORIGIN.PROXY,
    error: {
        type: PROXY_ERROR.HTTP_REQUEST_DENIED,
        origin: RESPONSE_ORIGIN.PROXY,
        hop: FAILED_HOP.FREVO,
        status: STATUS_CODE.TOO_MANY_REQUESTS,
    },
};

// Escolhido uma vez, na partida, como a reescrita de caminho: o handler resultante já limita, ou não. O limite
// acompanha a função, para a configuração mostrada no painel. O logger chega com o handler: a linha de comando,
// que escolhe o limite, é lida antes de ele existir.
export type RateLimiting = ((handle: RequestHandler, logger: Logger) => RequestHandler) & { readonly limit?: RateLimit };

// O padrão: em desenvolvimento, um limite que ninguém pediu seria só uma surpresa.
export const UNLIMITED: RateLimiting = (handle) => handle;

// O que o proxy responde a um cliente sem fichas: em quantos segundos tentar de novo, e por quê.
export interface Rejection {
    retryAfterSeconds: number;
    message: string;
}

// A capacidade é o próprio número: com "10/s", cabem 10 requisições de uma vez, e elas voltam ao longo de 1 s.
export function parseRateLimit(text: string): Result<RateLimit, string> {
    const [, requests, unit] = RATE_LIMIT_PATTERN.exec(text) ?? [];
    if (requests === undefined || !isPeriodUnit(unit)) {
        return fail(`Limite inválido: "${text}". Use requisições por segundo ou por minuto, como 10/s ou 600/m`);
    }

    const capacity = Number(requests);
    return succeed({ capacity, refillPerSecond: capacity / PERIOD_SECONDS[unit] });
}

export function parseRateLimiting(text: string): Result<RateLimiting, string> {
    const limit = parseRateLimit(text);
    return limit.ok ? succeed(limitRateTo(limit.value)) : limit;
}

function isPeriodUnit(unit: string | undefined): unit is PeriodUnit {
    return unit !== undefined && Object.hasOwn(PERIOD_SECONDS, unit);
}

export function limitRateTo(limit: RateLimit, clock: Clock = MONOTONIC_CLOCK): RateLimiting {
    const limitRateWith = (handle: RequestHandler, logger: Logger): RequestHandler =>
        limitRate(handle, { limiter: new RateLimiter(limit, clock), logger });
    return Object.assign(limitRateWith, { limit });
}

// Quem decide se a requisição passa, e onde escrever a recusa.
interface RateGuard {
    limiter: RateLimiter;
    logger: Logger;
}

// O 429 sai do proxy, antes de encaminhar: a requisição recusada nunca chega ao backend.
function limitRate(handle: RequestHandler, { limiter, logger }: RateGuard): RequestHandler {
    return async (request, client) => {
        const token = limiter.take(client.remoteAddress);
        return token.ok ? handle(request, client) : logAndBuildTooManyRequests(token.error, scopeLoggerTo(request, logger));
    };
}

// RFC 6585 §4: o Retry-After diz ao cliente quando a próxima ficha estará no balde.
function logAndBuildTooManyRequests(rejection: Rejection, logger: Logger): HttpResponse {
    const status = STATUS_CODE.TOO_MANY_REQUESTS;
    logger.warn(`Resposta ${status} do proxy: ${rejection.message}`, { status, retryAfterSeconds: rejection.retryAfterSeconds });
    const headers = new Map([
        [HEADER.RETRY_AFTER, String(rejection.retryAfterSeconds)],
        [HEADER.PROXY_STATUS, serializeGeneratedStatus({ error: PROXY_ERROR.HTTP_REQUEST_DENIED })],
    ]);
    return { status: STATUS_CODE.TOO_MANY_REQUESTS, headers, body: rejection.message + LF, report: REQUEST_DENIED_REPORT };
}

// Um balde por cliente, identificado pelo endereço da conexão TCP, e não pelo X-Forwarded-For, que o cliente poderia
// forjar para ganhar um balde novo a cada requisição.
export class RateLimiter {
    private readonly buckets = new Map<string, TokenBucket>();
    private sweptAt: number;

    constructor(
        private readonly limit: RateLimit,
        private readonly clock: Clock,
    ) {
        this.sweptAt = clock();
    }

    take(client: string): Result<void, Rejection> {
        this.forgetFullBucketsPeriodically();
        const token = this.findOrCreateBucket(client).take();
        return token.ok ? token : fail(this.describeRejection(token.error));
    }

    // Quantos clientes têm um balde guardado: os que pediram algo desde que o balde deles encheu pela última vez.
    countTrackedClients(): number {
        return this.buckets.size;
    }

    private findOrCreateBucket(client: string): TokenBucket {
        const bucket = this.buckets.get(client) ?? new TokenBucket(this.limit, this.clock);
        this.buckets.set(client, bucket);
        return bucket;
    }

    // Sem a limpeza, o mapa cresceria com cada cliente que já passou por aqui. Um balde cheio é igual a um novo, e
    // a cada intervalo de uma reposição completa, todo balde que não foi usado nele já encheu.
    private forgetFullBucketsPeriodically(): void {
        const now = this.clock();
        if (now - this.sweptAt >= this.msToRefillCompletely()) {
            this.forgetFullBuckets(now);
        }
    }

    private forgetFullBuckets(now: number): void {
        this.sweptAt = now;
        for (const [client, bucket] of this.buckets) {
            if (bucket.isFull()) {
                this.buckets.delete(client);
            }
        }
    }

    private msToRefillCompletely(): number {
        return (this.limit.capacity / this.limit.refillPerSecond) * MS_PER_SECOND;
    }

    private describeRejection(msUntilNextToken: number): Rejection {
        const retryAfterSeconds = Math.ceil(msUntilNextToken / MS_PER_SECOND);
        const message =
            `O frevo recusou a requisição antes de encaminhá-la: o limite de requisições (${this.limit.capacity} de uma vez) ` +
            `foi atingido. Tente de novo em ${retryAfterSeconds} s`;
        return { retryAfterSeconds, message };
    }
}
