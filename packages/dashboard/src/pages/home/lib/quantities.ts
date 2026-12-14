import { formatMetricNumber } from "./metric-numbers";

interface ByteUnit {
    symbol: string;
    size: number;
}

const BYTES_PER_KIBIBYTE = 1024;
const MILLISECONDS_PER_SECOND = 1000;
const BYTES: ByteUnit = { symbol: "B", size: 1 };
// Em potências de 1024, como os limites do frevo (16 KiB, 1 MiB): KiB, e não KB, para o número não mentir.
const BYTE_UNITS: readonly ByteUnit[] = [
    BYTES,
    { symbol: "KiB", size: BYTES_PER_KIBIBYTE },
    { symbol: "MiB", size: BYTES_PER_KIBIBYTE ** 2 },
    { symbol: "GiB", size: BYTES_PER_KIBIBYTE ** 3 },
];

// Milissegundos até um segundo, e segundos depois: "23 ms", "1,2 s".
export function formatDuration(milliseconds: number): string {
    if (milliseconds < MILLISECONDS_PER_SECOND) return `${formatMetricNumber(milliseconds)} ms`;
    return `${formatMetricNumber(milliseconds / MILLISECONDS_PER_SECOND)} s`;
}

// Na maior unidade em que o número fica a partir de 1: "512 B", "4,1 KiB", "3 MiB".
export function formatBytes(bytes: number): string {
    const unit = BYTE_UNITS.findLast(({ size }) => bytes >= size) ?? BYTES;
    return `${formatMetricNumber(bytes / unit.size)} ${unit.symbol}`;
}
