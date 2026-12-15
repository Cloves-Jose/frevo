import { EXCHANGE_KIND, FAILED_HOP, RESPONSE_ORIGIN, type ExchangeEvent, type ExchangeTimings } from "@frevo/events";

export const STEP_TONE = {
    NORMAL: "normal",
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

// A requisição chegando, quem preparou a resposta (o backend, em até três passos, ou o frevo) e a resposta saindo.
export function describeTimeline(exchange: ExchangeEvent): TimelineStep[] {
    const answer = describeAnswer(exchange).map((step) => ({ ...step, tone: STEP_TONE.NORMAL }));
    const steps = [...describeArrival(exchange.timings), ...answer];
    return [...markFailure(steps, exchange), describeDelivery(exchange)];
}

// A chegada fica antes do zero: a contagem começa quando a requisição termina de ser lida.
function describeArrival({ receiveMs }: ExchangeTimings): TimelineStep[] {
    if (receiveMs === undefined) return [];
    return [{ label: "Requisição lida do cliente", startMs: -receiveMs, endMs: 0, tone: STEP_TONE.NORMAL }];
}

function describeAnswer(exchange: ExchangeEvent): UntonedStep[] {
    const { attempts, timings } = exchange;
    if (attempts.length === 1) return describeAttempt(timings);
    return [{ label: unsplitAnswerLabelOf(exchange), startMs: 0, endMs: timings.firstByteMs }];
}

// Com várias tentativas, o evento não diz quando cada uma começou: um passo só, e os tempos de cada uma ficam na lista
// de tentativas. Sem nenhuma, quem respondeu foi o frevo.
function unsplitAnswerLabelOf({ attempts, request, response }: ExchangeEvent): string {
    if (request === undefined) return "Espera pela requisição";
    if (attempts.length > 1) return `${attempts.length} tentativas nos backends`;
    return response.origin === RESPONSE_ORIGIN.PROXY ? "Decisão do frevo" : "Resposta preparada pelo frevo";
}

// O último passo que começou vai até a cabeça da resposta: sem a conexão aberta, é a própria conexão que falhou.
function describeAttempt({ connectMs, sentMs, firstByteMs }: ExchangeTimings): UntonedStep[] {
    const connection = { label: "Conexão com o backend", startMs: 0, endMs: connectMs ?? firstByteMs };
    if (connectMs === undefined) return [connection];
    const sending = { label: "Envio ao backend", startMs: connectMs, endMs: sentMs ?? firstByteMs };
    if (sentMs === undefined) return [connection, sending];
    return [connection, sending, { label: "Espera pela resposta", startMs: sentMs, endMs: firstByteMs }];
}

function markFailure(steps: TimelineStep[], exchange: ExchangeEvent): TimelineStep[] {
    const last = steps.at(-1);
    if (last === undefined || !failedBeforeResponse(exchange)) return steps;
    return [...steps.slice(0, -1), { ...last, tone: STEP_TONE.FAILED }];
}

function failedBeforeResponse({ error }: ExchangeEvent): boolean {
    return error !== undefined && error.hop !== FAILED_HOP.RESPONSE_BODY;
}

function describeDelivery(exchange: ExchangeEvent): TimelineStep {
    const { kind, response, timings } = exchange;
    const label = kind === EXCHANGE_KIND.WEBSOCKET ? "Túnel aberto" : `${response.status} enviado ao cliente`;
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
