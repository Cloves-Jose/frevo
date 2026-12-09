import { fail, succeed, type Result } from "./result.js";

// Um número positivo, sem zeros à esquerda, seguido da unidade: "500ms", "30s", "5m".
const DURATION_PATTERN = /^([1-9]\d{0,6})(ms|s|m)$/;
const MS_PER_UNIT = { ms: 1, s: 1_000, m: 60_000 } as const;
// O maior prazo que um timer do Node aceita (um inteiro de 32 bits com sinal). Acima disso, o Node avisa e usa 1 ms:
// um prazo de "100 dias" viraria um timeout imediato.
const MAX_TIMER_MS = 2 ** 31 - 1;

type DurationUnit = keyof typeof MS_PER_UNIT;

// Uma duração escrita por uma pessoa, em milissegundos, pronta para um timer.
export function parseDuration(text: string): Result<number, string> {
    const [, amount, unit] = DURATION_PATTERN.exec(text) ?? [];
    if (amount === undefined || !isDurationUnit(unit)) {
        return fail(`Duração inválida: "${text}". Use um número com ms, s ou m, como 500ms, 30s ou 5m`);
    }

    const ms = Number(amount) * MS_PER_UNIT[unit];
    return ms <= MAX_TIMER_MS ? succeed(ms) : fail(`Duração longa demais: "${text}". O máximo é ${MAX_TIMER_MS} ms, cerca de 24 dias`);
}

function isDurationUnit(unit: string | undefined): unit is DurationUnit {
    return unit !== undefined && Object.hasOwn(MS_PER_UNIT, unit);
}
