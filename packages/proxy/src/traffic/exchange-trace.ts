import {
    COMPLETION,
    EXCHANGE_PHASE,
    FAILED_HOP,
    FREVO_ERROR,
    PROXY_ERROR,
    RESPONSE_ORIGIN,
    type ExchangeError,
    type ExchangeEvent,
    type ExchangeOutcome,
    type ExchangeTimings,
    type RecordedResponse,
    type ResponseOrigin,
} from "@frevo/events";
import type { ConnectionInfo } from "../http/handler.js";
import type { HttpRequest } from "../http/request.js";
import type { HandlerResponse, ResponseReport } from "../http/response.js";
import { chooseWriteOptions } from "../http/response-writer.js";
import { optionalField } from "../shared/optional-field.js";
import { describeClient, describeKind, recordRequest, recordResponse } from "./recorded-message.js";
import { meterResponse } from "./response-meter.js";
import { recordSafely, type TrafficSettings } from "./traffic-settings.js";

// O que se sabe de uma troca antes do handler: a requisição como chegou, de onde, os identificadores, se ela ficou
// guardada para ser repetida e, numa repetição, o id da troca repetida.
export interface TraceStart {
    id: string;
    requestId: string;
    request: HttpRequest;
    connection: ConnectionInfo;
    replayable: boolean;
    replayOf?: string;
}

const NO_ATTEMPTS: ExchangeEvent["attempts"] = [];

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
    private describeStart(response: HandlerResponse): ExchangeEvent {
        const report: ResponseReport = response.report ?? { origin: this.settings.origin };
        return {
            ...this.describeIdentity(),
            phase: EXCHANGE_PHASE.STARTED,
            kind: describeKind(response),
            request: recordRequest(this.start, report.forwarded),
            ...optionalField("backend", report.backend),
            attempts: report.attempts ?? NO_ATTEMPTS,
            response: this.describeResponse(response, report),
            timings: this.describeTimings(report),
            ...optionalField("error", report.error),
            ...optionalField("chaos", report.chaos),
        };
    }

    private describeResponse(response: HandlerResponse, report: ResponseReport): RecordedResponse {
        const recorded = recordResponse(response, chooseWriteOptions(this.start.request));
        return { ...recorded, origin: report.origin, ...optionalField("fromBackend", report.fromBackend) };
    }

    private describeTimings(report: ResponseReport): ExchangeTimings {
        return {
            ...optionalField("receiveMs", this.start.connection.receiveMs),
            ...optionalField("connectMs", report.connectMs),
            ...optionalField("sentMs", report.sentMs),
            firstByteMs: this.elapsedMs(),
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
    private describeIdentity(): Pick<ExchangeEvent, "id" | "requestId" | "replayOf" | "startedAt" | "client"> {
        const { id, requestId, replayOf, connection } = this.start;
        return { id, requestId, ...optionalField("replayOf", replayOf), startedAt: this.startedAt, client: describeClient(connection) };
    }

    private elapsedMs(): number {
        return this.settings.clock() - this.startedMs;
    }

    private record(event: ExchangeEvent): void {
        recordSafely(this.settings, event);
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
