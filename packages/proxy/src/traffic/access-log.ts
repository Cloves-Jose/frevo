import { EXCHANGE_PHASE, type ExchangeEvent, type ExchangeOutcome, type SimulatedFault, type TunnelCloser } from "@frevo/events";
import type { LogFields } from "../shared/log-entry.js";
import type { Logger } from "../shared/logger.js";
import type { TrafficRecorder } from "./traffic-settings.js";

const FIRST_ERROR_STATUS = 400;
const NOTHING = "";
const CLOSER_NAMES: Readonly<Record<TunnelCloser, string>> = { client: "cliente", backend: "backend" };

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
function describeExchange(event: ExchangeEvent): string {
    const head = `${describeRequest(event)} → ${event.response.status}${describeError(event)}`;
    return `${head} em ${measureDuration(event)} ms${describeBytes(event.outcome)}${describeBackend(event)}${describeChaos(event)}`;
}

// A recusa não chegou a ser entendida: no lugar do método e do alvo, a primeira linha, entre aspas.
function describeRequest({ request, received }: ExchangeEvent): string {
    return request === undefined ? `"${received?.firstLine ?? NOTHING}"` : `${request.method} ${request.target}`;
}

function describeError({ error }: ExchangeEvent): string {
    return error === undefined ? NOTHING : ` ${error.type} (${error.hop})`;
}

function describeBytes(outcome: ExchangeOutcome | undefined): string {
    if (outcome?.tunnel === undefined) {
        return `, ${outcome?.bodyBytes ?? 0} B`;
    }
    const { bytesToBackend, bytesToClient, closedBy } = outcome.tunnel;
    return `, túnel com ${bytesToBackend} B ao backend e ${bytesToClient} B ao cliente, fechado pelo ${CLOSER_NAMES[closedBy]}`;
}

function describeBackend({ backend }: ExchangeEvent): string {
    return backend === undefined ? NOTHING : `, por ${backend}`;
}

function describeChaos({ chaos }: ExchangeEvent): string {
    return `${describeLatency(chaos?.latencyMs)}${describeFault(chaos?.fault)}`;
}

function describeLatency(latencyMs: number | undefined): string {
    return latencyMs === undefined ? NOTHING : `, com ${latencyMs} ms de latência simulada`;
}

function describeFault(fault: SimulatedFault | undefined): string {
    return fault === undefined ? NOTHING : `, falha simulada (${fault})`;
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
