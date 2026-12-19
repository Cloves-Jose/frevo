import {
    CONNECTION_USE,
    EXCHANGE_KIND,
    FAILED_HOP,
    RESPONSE_ORIGIN,
    type Attempt,
    type ExchangeEvent,
    type ExchangeTimings,
} from "@frevo/events";

import type { Locale } from "../../../shared/i18n";
import { EXCHANGE_MESSAGES, type TimelineStepMessages } from "../i18n";

export const STEP_TONE = {
    NORMAL: "normal",
    // O que o chaos provocou de propósito.
    SIMULATED: "simulated",
    // O passo em que a troca falhou.
    FAILED: "failed",
    // A resposta de erro que o frevo gerou por causa da falha.
    ERROR_RESPONSE: "error-response",
} as const;

export type StepTone = (typeof STEP_TONE)[keyof typeof STEP_TONE];

// Um passo da troca, em milissegundos a partir do fim da leitura da requisição; sem o fim, ainda em andamento.
export interface TimelineStep {
    label: string;
    startMs: number;
    endMs?: number | undefined;
    tone: StepTone;
}

type UntonedStep = Omit<TimelineStep, "tone">;

// A requisição chegando, a latência simulada, se houver, quem preparou a resposta (o backend, em até três passos, ou o frevo) e a resposta saindo.
export function describeTimeline(exchange: ExchangeEvent, locale: Locale): TimelineStep[] {
    const messages = EXCHANGE_MESSAGES[locale].timeline.steps;
    const answer = describeAnswer(exchange, messages).map((step) => ({ ...step, tone: STEP_TONE.NORMAL }));
    const beforeAnswer = [...describeArrival(exchange.timings, messages), ...describeSimulatedLatency(exchange, messages)];
    const steps = [...beforeAnswer, ...answer];
    return [...markFailure(steps, exchange), describeDelivery(exchange, messages)];
}

// A chegada fica antes do zero: a contagem começa quando a requisição termina de ser lida.
function describeArrival({ receiveMs }: ExchangeTimings, { arrival }: TimelineStepMessages): TimelineStep[] {
    if (receiveMs === undefined) return [];
    return [{ label: arrival, startMs: -receiveMs, endMs: 0, tone: STEP_TONE.NORMAL }];
}

function describeSimulatedLatency(exchange: ExchangeEvent, { simulatedLatency }: TimelineStepMessages): TimelineStep[] {
    if (exchange.chaos?.latencyMs === undefined) return [];
    return [{ label: simulatedLatency, startMs: 0, endMs: answerStartOf(exchange), tone: STEP_TONE.SIMULATED }];
}

// O frevo só começa a preparar a resposta depois da latência simulada.
function answerStartOf({ chaos }: ExchangeEvent): number {
    return chaos?.latencyMs ?? 0;
}

function describeAnswer(exchange: ExchangeEvent, messages: TimelineStepMessages): UntonedStep[] {
    const { attempts, timings } = exchange;
    const startMs = answerStartOf(exchange);
    const [attempt, ...others] = attempts;
    if (attempt !== undefined && others.length === 0) return describeAttempt({ attempt, timings, startMs }, messages);
    return [{ label: unsplitAnswerLabelOf(exchange, messages), startMs, endMs: timings.firstByteMs }];
}

// Com várias tentativas, o evento não diz quando cada uma começou: um passo só, e os tempos de cada uma ficam na lista
// de tentativas. Sem nenhuma, quem respondeu foi o frevo.
function unsplitAnswerLabelOf({ attempts, request, response }: ExchangeEvent, messages: TimelineStepMessages): string {
    if (request === undefined) return messages.requestWait;
    if (attempts.length > 1) return messages.attempts(attempts.length);
    return response.origin === RESPONSE_ORIGIN.PROXY ? messages.frevoDecision : messages.frevoAnswer;
}

interface AttemptSpan {
    attempt: Attempt;
    timings: ExchangeTimings;
    startMs: number;
}

// O último passo que começou vai até a cabeça da resposta: sem a conexão aberta, é a própria conexão que falhou. Os
// tempos da conexão e do envio contam desde o início da tentativa.
function describeAttempt({ attempt, timings, startMs }: AttemptSpan, messages: TimelineStepMessages): UntonedStep[] {
    const { connectMs, sentMs, firstByteMs } = timings;
    const connectedAt = connectMs === undefined ? firstByteMs : startMs + connectMs;
    const connection = { label: connectionLabelOf(attempt, messages), startMs, endMs: connectedAt };
    if (connectMs === undefined) return [connection];
    const sentAt = sentMs === undefined ? firstByteMs : startMs + sentMs;
    const sending = { label: messages.sending, startMs: connectedAt, endMs: sentAt };
    if (sentMs === undefined) return [connection, sending];
    return [connection, sending, { label: messages.responseWait, startMs: sentAt, endMs: firstByteMs }];
}

// A reaproveitada já estava aberta: o passo continua na lista, com zero, para dizer por que não houve espera.
function connectionLabelOf({ connection }: Attempt, messages: TimelineStepMessages): string {
    return connection === CONNECTION_USE.REUSED ? messages.reusedConnection : messages.connection;
}

function markFailure(steps: TimelineStep[], exchange: ExchangeEvent): TimelineStep[] {
    const last = steps.at(-1);
    if (last === undefined || !failedBeforeResponse(exchange)) return steps;
    return [...steps.slice(0, -1), { ...last, tone: STEP_TONE.FAILED }];
}

function failedBeforeResponse({ error }: ExchangeEvent): boolean {
    return error !== undefined && error.hop !== FAILED_HOP.RESPONSE_BODY;
}

function describeDelivery(exchange: ExchangeEvent, { tunnel, delivery }: TimelineStepMessages): TimelineStep {
    const { kind, response, timings } = exchange;
    const label = kind === EXCHANGE_KIND.WEBSOCKET ? tunnel : delivery(response.status);
    return { label, startMs: timings.firstByteMs, endMs: timings.totalMs, tone: deliveryToneOf(exchange) };
}

function deliveryToneOf(exchange: ExchangeEvent): StepTone {
    if (exchange.error === undefined) return STEP_TONE.NORMAL;
    return failedBeforeResponse(exchange) ? STEP_TONE.ERROR_RESPONSE : STEP_TONE.FAILED;
}

// Onde a barra de um passo começa e quanto ela ocupa, em porcentagem da linha do tempo inteira.
export interface LaidOutStep extends TimelineStep {
    offsetPercent: number;
    widthPercent: number;
}

const FULL_PERCENT = 100;

export function layOutSteps(steps: readonly TimelineStep[]): LaidOutStep[] {
    const start = Math.min(...steps.map(({ startMs }) => startMs));
    const end = Math.max(...steps.map(({ startMs, endMs }) => endMs ?? startMs));
    const percentOf = (milliseconds: number) => (end === start ? 0 : (milliseconds / (end - start)) * FULL_PERCENT);
    return steps.map((step) => ({
        ...step,
        offsetPercent: percentOf(step.startMs - start),
        widthPercent: percentOf(stepDurationOf(step) ?? 0),
    }));
}

// O fim da escrita é avisado por um callback, e pode chegar depois da resposta: a duração nunca fica negativa.
export function stepDurationOf({ startMs, endMs }: TimelineStep): number | undefined {
    return endMs === undefined ? undefined : Math.max(0, endMs - startMs);
}
