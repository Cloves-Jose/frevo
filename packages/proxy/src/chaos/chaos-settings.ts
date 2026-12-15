import { parseDuration } from "../shared/duration.js";
import { optionalField } from "../shared/optional-field.js";
import { combineResults, fail, succeed, type Result } from "../shared/result.js";

// Cada requisição espera entre latencyMs - jitterMs e latencyMs + jitterMs.
export interface SimulatedLatency {
    latencyMs: number;
    jitterMs: number;
}

// Os problemas que o frevo provoca de propósito, só os que foram pedidos.
export interface ChaosSettings {
    latency?: SimulatedLatency;
}

// O padrão: ninguém deve encontrar um atraso que não pediu.
export const NO_CHAOS: ChaosSettings = {};

const PARAMETER = {
    LATENCY: "latency",
    JITTER: "jitter",
} as const;

type ParameterName = (typeof PARAMETER)[keyof typeof PARAMETER];
type Parameter = readonly [name: ParameterName, ms: number];

const PARAMETER_NAMES: ReadonlySet<string> = new Set(Object.values(PARAMETER));
const PARAMETER_SEPARATOR = ",";
const PARAMETER_PATTERN = /^([a-z]+)=(.+)$/;
// Folgado para testar qualquer timeout de um cliente, e longe do limite de um timer do Node mesmo com o jitter somado.
const MAX_LATENCY_MS = 300_000;
const CHAOS_HINT = "Use latency=<duração> e, se quiser, jitter=<duração>, separados por vírgula, como latency=200ms,jitter=50ms";

// "latency=200ms,jitter=50ms"
export function parseChaos(text: string): Result<ChaosSettings, string> {
    const parameters = combineResults(text.split(PARAMETER_SEPARATOR).map(parseParameter));
    return parameters.ok ? readSettings(parameters.value) : parameters;
}

function parseParameter(text: string): Result<Parameter, string> {
    const [, name, value] = PARAMETER_PATTERN.exec(text.trim()) ?? [];
    if (value === undefined || !isParameterName(name)) {
        return fail(`Parâmetro de chaos inválido: "${text}". ${CHAOS_HINT}`);
    }

    const duration = parseDuration(value);
    return duration.ok ? succeed([name, duration.value]) : duration;
}

function isParameterName(name: string | undefined): name is ParameterName {
    return name !== undefined && PARAMETER_NAMES.has(name);
}

function readSettings(parameters: readonly Parameter[]): Result<ChaosSettings, string> {
    const durations = new Map(parameters);
    if (durations.size < parameters.length) {
        return fail(`Parâmetro de chaos repetido. ${CHAOS_HINT}`);
    }

    const latency = readLatency(durations);
    return latency.ok ? succeed(optionalField("latency", latency.value)) : latency;
}

// O jitter é a variação em torno da latência: maior que ela, pediria uma espera negativa. Sozinho, não varia nada.
function readLatency(durations: ReadonlyMap<ParameterName, number>): Result<SimulatedLatency, string> {
    const latencyMs = durations.get(PARAMETER.LATENCY) ?? 0;
    const jitterMs = durations.get(PARAMETER.JITTER) ?? 0;
    if (latencyMs > MAX_LATENCY_MS) {
        return fail("Latência longa demais: o máximo é 5m");
    }

    return jitterMs <= latencyMs ? succeed({ latencyMs, jitterMs }) : fail(`O jitter não pode ser maior que a latência. ${CHAOS_HINT}`);
}
