import type { Measurement } from "./load.ts";

const BYTES_PER_MB = 1_000_000;
const BYTES_PER_MIB = 1024 * 1024;
const NUMBERS = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 0 });
const DECIMALS = new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const NO_VALUE = "—";
const HEADER = [
    "| | Requisições por segundo | p50 | p99 | Corpo de 10 MB | Memória |",
    "|---|---:|---:|---:|---:|---:|",
];

// Um alvo numa rodada.
export interface Round {
    throughput: Measurement;
    latency: Measurement;
    transfer: Measurement;
    peakMemoryBytes: number;
}

export interface TargetRounds {
    name: string;
    rounds: readonly Round[];
}

// A mediana, e não a média: uma rodada atrapalhada por outro programa não muda o resultado.
export function median(values: readonly number[]): number {
    const sorted = [...values].sort((a, b) => a - b);
    const middle = sorted.length / 2;
    const [low, high] = [sorted[Math.ceil(middle) - 1], sorted[Math.floor(middle)]];
    if (low === undefined || high === undefined) {
        throw new Error("Não há mediana de uma lista vazia");
    }
    return (low + high) / 2;
}

export function formatTable(targets: readonly TargetRounds[]): string {
    return [...HEADER, ...targets.map(formatRow)].join("\n");
}

function formatRow({ name, rounds }: TargetRounds): string {
    const medianOf = (read: (round: Round) => number): number => median(rounds.map(read));
    const memory = medianOf(({ peakMemoryBytes }) => peakMemoryBytes);
    const cells = [
        NUMBERS.format(medianOf(({ throughput }) => throughput.requestsPerSecond)),
        `${DECIMALS.format(medianOf(({ latency }) => latency.p50Ms))} ms`,
        `${DECIMALS.format(medianOf(({ latency }) => latency.p99Ms))} ms`,
        `${NUMBERS.format(medianOf(({ transfer }) => transfer.bytesPerSecond) / BYTES_PER_MB)} MB/s`,
        memory === 0 ? NO_VALUE : `${NUMBERS.format(memory / BYTES_PER_MIB)} MiB`,
    ];
    return `| ${[name, ...cells].join(" | ")} |`;
}
