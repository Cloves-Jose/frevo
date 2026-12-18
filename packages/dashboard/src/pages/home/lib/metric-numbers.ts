import { RESPONSE_ORIGIN, type ErrorCounts, type ResponseOrigin } from "@frevo/events";

import type { Locale } from "../../../shared/i18n";
import { formatNumber } from "../../../shared/lib";

export interface OriginErrors {
    origin: ResponseOrigin;
    count: number;
}

export interface Measure {
    amount: string;
    unit: string;
}

const MILLISECONDS_PER_SECOND = 1000;
const WHOLE_NUMBERS_FROM = 10;

// O p50 e o p95 dividem uma coluna estreita: no máximo três algarismos, com segundos a partir
// de 1000 ms e a casa decimal só abaixo de 10.
export function describeLatency(milliseconds: number, locale: Locale): Measure {
    if (Math.round(milliseconds) < MILLISECONDS_PER_SECOND) return { amount: formatBriefly(milliseconds, locale), unit: "ms" };
    return { amount: formatBriefly(milliseconds / MILLISECONDS_PER_SECOND, locale), unit: "s" };
}

function formatBriefly(value: number, locale: Locale): string {
    return formatNumber(value < WHOLE_NUMBERS_FROM ? value : Math.round(value), locale);
}

export function countAllErrors(errors: ErrorCounts): number {
    return Object.values(errors).reduce((total, count) => total + count, 0);
}

// Só as origens que geraram erros, sempre na mesma ordem: a lista mostra o que aconteceu, e não quatro zeros.
export function originsWithErrors(errors: ErrorCounts): OriginErrors[] {
    return Object.values(RESPONSE_ORIGIN)
        .map((origin) => ({ origin, count: errors[origin] }))
        .filter(({ count }) => count > 0);
}
