import { SIMULATED_FAULT, type SimulatedFault } from "@frevo/events";
import { parseDuration } from "../shared/duration.js";
import { optionalField } from "../shared/optional-field.js";
import { combineNamedResults, combineResults, fail, succeed, type Result } from "../shared/result.js";
import { parsePercentage } from "./percentage.js";

// Cada requisição espera entre latencyMs - jitterMs e latencyMs + jitterMs.
export interface SimulatedLatency {
    latencyMs: number;
    jitterMs: number;
}

// A chance de cada falha, em porcentagem. Uma resposta sofre no máximo uma, então a soma não passa de 100.
export type FaultRates = Readonly<Partial<Record<SimulatedFault, number>>>;

// Os problemas que o frevo provoca de propósito, só os que foram pedidos.
export interface ChaosSettings {
    latency?: SimulatedLatency;
    faults?: FaultRates;
}

// O padrão: ninguém deve encontrar um problema que não pediu.
export const NO_CHAOS: ChaosSettings = {};

// Um backend lento, que de vez em quando falha de cada um dos três jeitos: o bastante para ver como o cliente reage,
// sem conhecer os parâmetros.
const SCENARIOS: ReadonlyMap<string, ChaosSettings> = new Map([
    [
        "unstable-backend",
        {
            latency: { latencyMs: 300, jitterMs: 200 },
            faults: { [SIMULATED_FAULT.ERROR]: 10, [SIMULATED_FAULT.DROP]: 5, [SIMULATED_FAULT.CUT]: 5 },
        },
    ],
]);

const LATENCY = "latency";
const JITTER = "jitter";
const FAULTS: readonly SimulatedFault[] = Object.values(SIMULATED_FAULT);

type ParameterName = typeof LATENCY | typeof JITTER | SimulatedFault;
type Parameter = readonly [name: ParameterName, value: number];
type ParameterValues = ReadonlyMap<ParameterName, number>;

const PARAMETER_PARSERS: Readonly<Record<ParameterName, (text: string) => Result<number, string>>> = {
    [LATENCY]: parseDuration,
    [JITTER]: parseDuration,
    [SIMULATED_FAULT.ERROR]: parsePercentage,
    [SIMULATED_FAULT.DROP]: parsePercentage,
    [SIMULATED_FAULT.CUT]: parsePercentage,
};
const PARAMETER_SEPARATOR = ",";
const PARAMETER_PATTERN = /^([a-z]+)=(.+)$/;
// Folgado para testar qualquer timeout de um cliente, e longe do limite de um timer do Node mesmo com o jitter somado.
const MAX_LATENCY_MS = 300_000;
const MAX_TOTAL_PERCENT = 100;
const CHAOS_HINT =
    `Use um cenário pronto (${[...SCENARIOS.keys()].join(", ")}) ou os parâmetros ${Object.keys(PARAMETER_PARSERS).join(", ")}, ` +
    "separados por vírgula, como latency=200ms,jitter=50ms,error=10%";

// "unstable-backend" ou "latency=200ms,jitter=50ms,error=10%"
export function parseChaos(text: string): Result<ChaosSettings, string> {
    const scenario = SCENARIOS.get(text);
    return scenario === undefined ? parseParameters(text) : succeed(scenario);
}

function parseParameters(text: string): Result<ChaosSettings, string> {
    const parameters = combineResults(text.split(PARAMETER_SEPARATOR).map(parseParameter));
    return parameters.ok ? readSettings(parameters.value) : parameters;
}

function parseParameter(text: string): Result<Parameter, string> {
    const [, name, value] = PARAMETER_PATTERN.exec(text.trim()) ?? [];
    if (value === undefined || !isParameterName(name)) {
        return fail(`Parâmetro de chaos inválido: "${text}". ${CHAOS_HINT}`);
    }

    const parsed = PARAMETER_PARSERS[name](value);
    return parsed.ok ? succeed([name, parsed.value]) : parsed;
}

function isParameterName(name: string | undefined): name is ParameterName {
    return name !== undefined && Object.hasOwn(PARAMETER_PARSERS, name);
}

function readSettings(parameters: readonly Parameter[]): Result<ChaosSettings, string> {
    const values: ParameterValues = new Map(parameters);
    if (values.size < parameters.length) {
        return fail(`Parâmetro de chaos repetido. ${CHAOS_HINT}`);
    }

    const settings = combineNamedResults({ latency: readLatency(values), faults: readFaults(values) });
    if (!settings.ok) {
        return settings;
    }
    return succeed({ ...optionalField("latency", settings.value.latency), ...optionalField("faults", settings.value.faults) });
}

// O jitter é a variação em torno da latência: maior que ela, pediria uma espera negativa. Sozinho, não varia nada.
function readLatency(values: ParameterValues): Result<SimulatedLatency | undefined, string> {
    const latencyMs = values.get(LATENCY) ?? 0;
    const jitterMs = values.get(JITTER) ?? 0;
    if (latencyMs > MAX_LATENCY_MS) {
        return fail("Latência longa demais: o máximo é 5m");
    }
    if (jitterMs > latencyMs) {
        return fail(`O jitter não pode ser maior que a latência. ${CHAOS_HINT}`);
    }

    return succeed(latencyMs === 0 ? undefined : { latencyMs, jitterMs });
}

function readFaults(values: ParameterValues): Result<FaultRates | undefined, string> {
    const rates = FAULTS.flatMap((fault) => listRate(fault, values.get(fault)));
    const totalPercent = rates.reduce((total, [, percent]) => total + percent, 0);
    if (totalPercent > MAX_TOTAL_PERCENT) {
        return fail(`As falhas somam ${totalPercent}%: cada resposta sofre no máximo uma, então a soma vai até 100%`);
    }

    return succeed(rates.length === 0 ? undefined : Object.fromEntries(rates));
}

function listRate(fault: SimulatedFault, percent: number | undefined): [SimulatedFault, number][] {
    return percent === undefined ? [] : [[fault, percent]];
}
