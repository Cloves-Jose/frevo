import { createPerLocale, EXCHANGE_PHASE, type ExchangeEvent, type ExchangeOutcome } from "@frevo/events";
import type { LocalizedText } from "../shared/localized-text.js";
import type { LogFields } from "../shared/log-entry.js";
import type { Logger } from "../shared/logger.js";
import { ACCESS_LOG_PHRASES, type AccessLogPhrases } from "./messages.js";
import type { TrafficRecorder } from "./traffic-settings.js";

const FIRST_ERROR_STATUS = 400;
const NOTHING = "";
const PART_SEPARATOR = ", ";

// Uma linha por troca, quando ela termina: o que o terminal mostra de cada requisição, com o requestId que a liga às
// linhas do backend. Sai do evento, e não da conexão, porque só o registro do tráfego conhece o X-Request-Id.
export class AccessLog implements TrafficRecorder {
    constructor(private readonly logger: Logger) {}

    record(event: ExchangeEvent): void {
        if (event.phase === EXCHANGE_PHASE.FINISHED) {
            this.logExchange(event);
        }
    }

    // A troca que falhou, ou que terminou num erro do cliente ou do servidor, é um aviso.
    private logExchange(event: ExchangeEvent): void {
        const message = describeExchange(event);
        const fields = listFields(event);
        if (hasFailed(event)) {
            return this.logger.warn(message, fields);
        }
        this.logger.info(message, fields);
    }
}

function hasFailed({ error, response }: ExchangeEvent): boolean {
    return error !== undefined || response.status >= FIRST_ERROR_STATUS;
}

// "GET /api/users → 200 em 12 ms, 4213 B, por localhost:3000"
function describeExchange(event: ExchangeEvent): LocalizedText {
    const head = `${describeRequest(event)} → ${event.response.status}${describeError(event)}`;
    return createPerLocale((locale) => `${head} ${describeOutcome(event, ACCESS_LOG_PHRASES[locale])}`);
}

// A recusa não chegou a ser entendida: no lugar do método e do alvo, a primeira linha, entre aspas.
function describeRequest({ request, received }: ExchangeEvent): string {
    return request === undefined ? `"${received?.firstLine ?? NOTHING}"` : `${request.method} ${request.target}`;
}

function describeError({ error }: ExchangeEvent): string {
    return error === undefined ? NOTHING : ` ${error.type} (${error.hop})`;
}

// Só as partes que a troca teve, separadas por vírgula.
function describeOutcome(event: ExchangeEvent, phrases: AccessLogPhrases): string {
    const { backend, chaos, outcome } = event;
    const parts = [
        phrases.duration(measureDuration(event)),
        describeBytes(outcome, phrases),
        backend && phrases.servedBy(backend),
        chaos?.latencyMs !== undefined && phrases.simulatedLatency(chaos.latencyMs),
        chaos?.fault && phrases.simulatedFault(chaos.fault),
    ];
    return parts.filter(Boolean).join(PART_SEPARATOR);
}

function describeBytes(outcome: ExchangeOutcome | undefined, phrases: AccessLogPhrases): string {
    return outcome?.tunnel === undefined ? `${outcome?.bodyBytes ?? 0} B` : phrases.tunnel(outcome.tunnel);
}

function measureDuration({ timings }: ExchangeEvent): number {
    return Math.round(timings.totalMs ?? timings.firstByteMs);
}

// Para quem lê o JSON: os mesmos dados da mensagem, em campos com nomes fixos.
function listFields(event: ExchangeEvent): LogFields {
    return {
        requestId: event.requestId,
        exchangeId: event.id,
        kind: event.kind,
        method: event.request?.method,
        target: event.request?.target,
        firstLine: event.received?.firstLine,
        status: event.response.status,
        durationMs: measureDuration(event),
        bytes: event.outcome?.bodyBytes,
        backend: event.backend,
        error: event.error?.type,
        hop: event.error?.hop,
        chaosLatencyMs: event.chaos?.latencyMs,
        chaosFault: event.chaos?.fault,
    };
}
