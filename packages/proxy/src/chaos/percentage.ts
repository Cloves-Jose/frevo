import type { LocalizedText } from "../shared/localized-text.js";
import { fail, succeed, type Result } from "../shared/result.js";
import { CHAOS_MESSAGES } from "./messages.js";

// De 1% a 100%, sem casas decimais nem zeros à esquerda.
const PERCENTAGE_PATTERN = /^(100|[1-9]\d?)%$/;

export function parsePercentage(text: string): Result<number, LocalizedText> {
    const [, percent] = PERCENTAGE_PATTERN.exec(text) ?? [];
    return percent === undefined ? fail(CHAOS_MESSAGES.invalidPercentage(text)) : succeed(Number(percent));
}
