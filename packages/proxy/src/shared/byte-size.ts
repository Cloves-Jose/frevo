import type { LocalizedText } from "./localized-text.js";
import { SHARED_MESSAGES } from "./messages.js";
import { fail, succeed, type Result } from "./result.js";

// Um número positivo, sem zeros à esquerda, seguido da unidade: "512kb", "10mb".
const BYTE_SIZE_PATTERN = /^([1-9]\d{0,6})(kb|mb)$/i;
// Em potências de 1024, como o Nginx e os limites que o painel mostra em KiB e MiB.
const BYTES_PER_UNIT = { kb: 1024, mb: 1024 ** 2 } as const;

type ByteUnit = keyof typeof BYTES_PER_UNIT;

export function parseByteSize(text: string): Result<number, LocalizedText> {
    const [, amount, unit] = BYTE_SIZE_PATTERN.exec(text) ?? [];
    const knownUnit = unit?.toLowerCase();
    if (amount === undefined || !isByteUnit(knownUnit)) {
        return fail(SHARED_MESSAGES.invalidByteSize(text));
    }

    return succeed(Number(amount) * BYTES_PER_UNIT[knownUnit]);
}

function isByteUnit(unit: string | undefined): unit is ByteUnit {
    return unit !== undefined && Object.hasOwn(BYTES_PER_UNIT, unit);
}
