import { createPerLocale, type Locale } from "../i18n";

interface ByteUnit {
    symbol: string;
    size: number;
}

// O traço de uma medida que ainda não existe ou não se aplica.
export const NO_VALUE = "—";

const NUMBER_FORMATS = createPerLocale((locale) => new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }));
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

// No formato do idioma, com no máximo uma casa: "42,6" em português, "42.6" em inglês.
export function formatNumber(value: number, locale: Locale): string {
    return NUMBER_FORMATS[locale].format(value);
}

// Milissegundos até um segundo, e segundos depois: "23 ms", "1,2 s".
export function formatDuration(milliseconds: number, locale: Locale): string {
    if (milliseconds < MILLISECONDS_PER_SECOND) return `${formatNumber(milliseconds, locale)} ms`;
    return `${formatNumber(milliseconds / MILLISECONDS_PER_SECOND, locale)} s`;
}

// Na maior unidade em que o número fica a partir de 1: "512 B", "4,1 KiB", "3 MiB".
export function formatBytes(bytes: number, locale: Locale): string {
    const unit = BYTE_UNITS.findLast(({ size }) => bytes >= size) ?? BYTES;
    return `${formatNumber(bytes / unit.size, locale)} ${unit.symbol}`;
}
