import { docker } from "./docker.ts";
import { LARGE_FILE, LOAD_CPUS, NETWORK, SMALL_FILE } from "./targets.ts";

export const LOAD_IMAGE = "ghcr.io/hatoo/oha:1.17.0";
const DEADLINE_ABORT = "aborted due to deadline";
const SUCCESS = "200";
const MS_PER_SECOND = 1_000;

export interface Scenario {
    name: string;
    file: string;
    options: readonly string[];
}

// Abaixo do que o mais lento aguenta: saturado, um proxy mostra o tamanho da fila, e não o próprio atraso.
const FIXED_RATE = 500;
// As que um navegador abre por servidor. Espalhada por muitas conexões, a mesma taxa deixa cada uma parada entre duas
// requisições e esconde um atraso que só aparece quando elas vêm em seguida.
const BROWSER_CONNECTIONS = 6;
// Aquecimento: o V8 só compila o código quente depois de alguns segundos de uso.
export const WARM_UP: Scenario = { name: "aquecimento", file: SMALL_FILE, options: ["-z", "5s", "-c", "50"] };
export const SCENARIOS = {
    throughput: { name: "máximo de requisições", file: SMALL_FILE, options: ["-z", "10s", "-c", "50"] },
    // Com a correção, uma resposta lenta conta também o atraso das que esperaram por ela (coordinated omission).
    latency: { name: "taxa fixa", file: SMALL_FILE, options: ["-z", "10s", "-c", String(BROWSER_CONNECTIONS), "-q", String(FIXED_RATE), "--latency-correction"] },
    transfer: { name: "corpo de 10 MB", file: LARGE_FILE, options: ["-z", "10s", "-c", "4"] },
} as const satisfies Record<string, Scenario>;

export interface Measurement {
    requestsPerSecond: number;
    bytesPerSecond: number;
    p50Ms: number;
    p99Ms: number;
}

// O que interessa do JSON do oha.
interface OhaReport {
    summary: { requestsPerSec: number; sizePerSec: number };
    latencyPercentiles: { p50: number; p99: number };
    statusCodeDistribution: Record<string, number>;
    errorDistribution: Record<string, number>;
}

export function measure(url: string, { file, options }: Scenario): Measurement {
    const tool = ["run", "--rm", "--network", NETWORK, "--cpuset-cpus", LOAD_CPUS, LOAD_IMAGE];
    return readMeasurement(docker([...tool, "--no-tui", "--output-format", "json", ...options, `${url}/${file}`]));
}

export function readMeasurement(json: string): Measurement {
    const report = JSON.parse(json) as OhaReport;
    assertOnlySuccesses(report);
    const { summary, latencyPercentiles } = report;
    return {
        requestsPerSecond: summary.requestsPerSec,
        bytesPerSecond: summary.sizePerSec,
        p50Ms: latencyPercentiles.p50 * MS_PER_SECOND,
        p99Ms: latencyPercentiles.p99 * MS_PER_SECOND,
    };
}

// Um proxy que falha depressa pareceria rápido. As requisições cortadas pelo fim do tempo não são falhas.
function assertOnlySuccesses({ statusCodeDistribution, errorDistribution }: OhaReport): void {
    const statuses = Object.keys(statusCodeDistribution).filter((status) => status !== SUCCESS);
    const errors = Object.keys(errorDistribution).filter((error) => error !== DEADLINE_ABORT);
    if (statuses.length + errors.length > 0) {
        throw new Error(`Medição com falhas: ${JSON.stringify({ statusCodeDistribution, errorDistribution })}`);
    }
}
