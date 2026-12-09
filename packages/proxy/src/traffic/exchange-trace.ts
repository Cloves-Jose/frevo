import {
    COMPLETION,
    EXCHANGE_KIND,
    EXCHANGE_PHASE,
    FAILED_HOP,
    FRAMING,
    FREVO_ERROR,
    PROXY_ERROR,
    RESPONSE_ORIGIN,
    type ExchangeError,
    type ExchangeEvent,
    type ExchangeOutcome,
    type ResponseOrigin,
} from "@frevo/events";
import type { ConnectionInfo } from "../http/handler.js";
import type { HttpRequest } from "../http/request.js";
import type { HandlerResponse, ResponseReport } from "../http/response.js";
import { reasonPhraseOf, STATUS_CODE } from "../http/status.js";
import { optionalField } from "../shared/optional-field.js";
import { describeKind, recordRequest, recordResponse } from "./recorded-message.js";
import { meterResponse } from "./response-meter.js";
import type { TrafficSettings } from "./traffic-settings.js";

// O que se sabe de uma troca antes do handler: a requisição como chegou, de onde, e os identificadores.
export interface TraceStart {
    id: string;
    requestId: string;
    request: HttpRequest;
    connection: ConnectionInfo;
}

const NO_ATTEMPTS: ExchangeEvent["attempts"] = [];
const NO_HEADERS: ExchangeEvent["response"]["headers"] = [];
const NO_BODY_BYTES = 0;

// Uma troca, do fim da leitura da requisição ao fim da resposta. Registra o início quando a cabeça da resposta fica
// pronta, e o fim quando o corpo termina de passar ou o túnel fecha. Registrar nunca falha a requisição.
export class ExchangeTrace {
    private readonly startedAt: string;
    private readonly startedMs: number;

    constructor(
        private readonly start: TraceStart,
        private readonly settings: TrafficSettings,
    ) {
        this.startedAt = settings.wallClock().toISOString();
        this.startedMs = settings.clock();
    }

    // Devolve a resposta medida: quem a escreve não percebe a diferença.
    follow(response: HandlerResponse): HandlerResponse {
        const started = this.describeStart(response);
        this.record(started);
        const onEnd = (outcome: ExchangeOutcome): void => this.record(this.describeEnd(started, outcome));
        return meterResponse(response, { request: this.start.request, onEnd });
    }

    // O handler falhou: a conexão responde 500, e a troca termina aí, sem início registrado.
    recordFailure(): void {
        this.record(this.describeFailure());
    }

    private describeStart(response: HandlerResponse): ExchangeEvent {
        const report: ResponseReport = response.report ?? { origin: this.settings.origin };
        return {
            ...this.describeIdentity(),
            phase: EXCHANGE_PHASE.STARTED,
            kind: describeKind(response),
            request: recordRequest(this.start.request, report.forwarded),
            ...optionalField("backend", report.backend),
            attempts: report.attempts ?? NO_ATTEMPTS,
            response: { ...recordResponse(response, this.start.request), origin: report.origin },
            timings: { ...optionalField("connectMs", report.connectMs), firstByteMs: this.elapsedMs() },
            ...optionalField("error", report.error),
        };
    }

    private describeEnd(started: ExchangeEvent, outcome: ExchangeOutcome): ExchangeEvent {
        return {
            ...started,
            phase: EXCHANGE_PHASE.FINISHED,
            timings: { ...started.timings, totalMs: this.elapsedMs() },
            outcome,
            ...optionalField("error", started.error ?? describeInterruption(started, outcome)),
        };
    }

    // A resposta é o 500 que a conexão envia; os campos e o tamanho dela não passam por aqui.
    private describeFailure(): ExchangeEvent {
        const { origin } = this.settings;
        const status = STATUS_CODE.INTERNAL_SERVER_ERROR;
        const elapsedMs = this.elapsedMs();
        return {
            ...this.describeIdentity(),
            phase: EXCHANGE_PHASE.FINISHED,
            kind: EXCHANGE_KIND.HTTP,
            request: recordRequest(this.start.request, undefined),
            attempts: NO_ATTEMPTS,
            response: { status, reason: reasonPhraseOf(status), origin, headers: NO_HEADERS, framing: FRAMING.CONTENT_LENGTH },
            timings: { firstByteMs: elapsedMs, totalMs: elapsedMs },
            error: { type: FREVO_ERROR.INTERNAL_ERROR, origin, hop: FAILED_HOP.FREVO, status },
            outcome: { completion: COMPLETION.COMPLETE, bodyBytes: NO_BODY_BYTES },
        };
    }

    private describeIdentity(): Pick<ExchangeEvent, "id" | "requestId" | "startedAt" | "client"> {
        const { id, requestId, connection } = this.start;
        return { id, requestId, startedAt: this.startedAt, client: { address: connection.remoteAddress } };
    }

    private elapsedMs(): number {
        return this.settings.clock() - this.startedMs;
    }

    private record(event: ExchangeEvent): void {
        try {
            this.settings.recorder.record(event);
        } catch (error) {
            console.error("Falha ao registrar o tráfego:", error);
        }
    }
}

// Um corpo interrompido depois de a cabeça sair: do backend, a resposta veio incompleta; da aplicação, foi uma falha
// dela ao produzir o corpo (um arquivo que deixou de ser lido, por exemplo).
function describeInterruption(started: ExchangeEvent, outcome: ExchangeOutcome): ExchangeError | undefined {
    if (outcome.completion !== COMPLETION.INTERRUPTED) {
        return undefined;
    }
    const { origin, status } = started.response;
    return { type: interruptionTypeOf(origin), origin, hop: FAILED_HOP.RESPONSE_BODY, status };
}

function interruptionTypeOf(origin: ResponseOrigin): ExchangeError["type"] {
    return origin === RESPONSE_ORIGIN.BACKEND ? PROXY_ERROR.HTTP_RESPONSE_INCOMPLETE : FREVO_ERROR.INTERNAL_ERROR;
}
