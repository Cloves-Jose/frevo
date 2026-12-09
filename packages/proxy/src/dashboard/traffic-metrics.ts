import {
    EXCHANGE_KIND,
    EXCHANGE_PHASE,
    RESPONSE_ORIGIN,
    type ErrorCounts,
    type ExchangeEvent,
    type ExchangeKind,
    type LatencyPercentiles,
    type ResponseOrigin,
} from "@frevo/events";
import { MONOTONIC_CLOCK, type Clock } from "../shared/clock.js";
import { optionalField } from "../shared/optional-field.js";
import type { TrafficRecorder } from "../traffic/traffic-settings.js";

const MS_PER_SECOND = 1_000;
// Decisão do dashboard: as taxas olham o último minuto, em baldes de 1 s que vão sendo reaproveitados.
const WINDOW_SECONDS = 60;
// Acima de 1 000 requisições num segundo, as latências seguintes não entram: as contagens continuam exatas, e os
// percentis viram uma aproximação, em vez de milhões de amostras na memória durante um benchmark.
const MAX_LATENCIES_PER_SECOND = 1_000;
const FIRST_ERROR_STATUS = 400;
const MEDIAN = 0.5;
const NINETY_FIFTH = 0.95;

// Os números do tráfego que o frevo mede sozinho, sem perguntar ao servidor nem aos backends.
export interface TrafficSummary {
    requestsPerSecond: number;
    latencyMs?: LatencyPercentiles;
    errors: ErrorCounts;
    openStreams: number;
    openTunnels: number;
}

// As trocas que terminaram num mesmo segundo do relógio monotônico.
interface SecondBucket {
    second: number;
    exchanges: number;
    errors: Record<ResponseOrigin, number>;
    latencies: number[];
}

// Recebe os eventos de tráfego, como o hub, e resume o último minuto.
export class TrafficMetrics implements TrafficRecorder {
    private readonly buckets: SecondBucket[] = [];
    // As trocas que começaram e ainda não terminaram, pelo id: o tipo diz quais são streams e quais são túneis.
    private readonly openExchanges = new Map<string, ExchangeKind>();
    private readonly firstSecond: number;

    constructor(private readonly clock: Clock = MONOTONIC_CLOCK) {
        this.firstSecond = this.currentSecond();
    }

    record(event: ExchangeEvent): void {
        if (event.phase === EXCHANGE_PHASE.STARTED) {
            return this.trackOpening(event);
        }
        this.openExchanges.delete(event.id);
        this.count(event);
    }

    summarize(): TrafficSummary {
        const recent = this.listRecentBuckets();
        return {
            requestsPerSecond: sumOf(recent.map((bucket) => bucket.exchanges)) / this.elapsedSeconds(),
            ...optionalField("latencyMs", measurePercentiles(recent.flatMap((bucket) => bucket.latencies))),
            errors: sumErrors(recent),
            openStreams: this.countOpen(EXCHANGE_KIND.STREAM),
            openTunnels: this.countOpen(EXCHANGE_KIND.WEBSOCKET),
        };
    }

    private trackOpening(event: ExchangeEvent): void {
        this.openExchanges.set(event.id, event.kind);
    }

    private count(event: ExchangeEvent): void {
        const bucket = this.bucketOf(this.currentSecond());
        bucket.exchanges += 1;
        recordLatency(bucket, event.timings.firstByteMs);
        recordError(bucket, event);
    }

    private bucketOf(second: number): SecondBucket {
        const index = second % WINDOW_SECONDS;
        const reusable = this.buckets[index];
        if (reusable?.second === second) {
            return reusable;
        }
        const fresh = createBucket(second);
        this.buckets[index] = fresh;
        return fresh;
    }

    private listRecentBuckets(): SecondBucket[] {
        const oldestSecond = this.currentSecond() - WINDOW_SECONDS;
        return this.buckets.filter((bucket) => bucket.second > oldestSecond);
    }

    // Nos primeiros segundos depois da partida, dividir por 60 subestimaria a taxa.
    private elapsedSeconds(): number {
        return Math.min(WINDOW_SECONDS, this.currentSecond() - this.firstSecond + 1);
    }

    private countOpen(kind: ExchangeKind): number {
        return [...this.openExchanges.values()].filter((openKind) => openKind === kind).length;
    }

    private currentSecond(): number {
        return Math.floor(this.clock() / MS_PER_SECOND);
    }
}

function createBucket(second: number): SecondBucket {
    return { second, exchanges: 0, errors: countByOrigin(() => 0), latencies: [] };
}

function recordLatency(bucket: SecondBucket, latencyMs: number): void {
    if (bucket.latencies.length < MAX_LATENCIES_PER_SECOND) {
        bucket.latencies.push(latencyMs);
    }
}

// Um 4xx ou 5xx conta para quem o produziu: o backend, as rotas da aplicação, o proxy ou a conexão.
function recordError(bucket: SecondBucket, event: ExchangeEvent): void {
    if (event.response.status >= FIRST_ERROR_STATUS) {
        bucket.errors[event.response.origin] += 1;
    }
}

function sumErrors(buckets: SecondBucket[]): ErrorCounts {
    return countByOrigin((origin) => sumOf(buckets.map((bucket) => bucket.errors[origin])));
}

// Uma contagem para cada origem, inclusive as que não tiveram nenhum erro.
function countByOrigin(countOf: (origin: ResponseOrigin) => number): Record<ResponseOrigin, number> {
    return Object.fromEntries(Object.values(RESPONSE_ORIGIN).map((origin) => [origin, countOf(origin)])) as Record<ResponseOrigin, number>;
}

function measurePercentiles(latencies: number[]): LatencyPercentiles | undefined {
    const sorted = [...latencies].sort((first, second) => first - second);
    return sorted.length === 0 ? undefined : { p50: percentileOf(sorted, MEDIAN), p95: percentileOf(sorted, NINETY_FIFTH) };
}

// O método do posto mais próximo (nearest rank): o menor valor que deixa a fração pedida das amostras abaixo ou igual.
function percentileOf(sorted: number[], fraction: number): number {
    return sorted[Math.ceil(fraction * sorted.length) - 1] ?? 0;
}

function sumOf(values: number[]): number {
    return values.reduce((total, value) => total + value, 0);
}
