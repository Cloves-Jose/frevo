import { RESPONSE_ORIGIN, type ErrorCounts, type ResponseOrigin } from "@frevo/events";

const NUMBER_FORMAT = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 });

export interface OriginErrors {
    origin: ResponseOrigin;
    count: number;
}

export function formatMetricNumber(value: number): string {
    return NUMBER_FORMAT.format(value);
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

export function pluralize(count: number, forms: Readonly<{ one: string; other: string }>): string {
    return count === 1 ? forms.one : forms.other;
}
