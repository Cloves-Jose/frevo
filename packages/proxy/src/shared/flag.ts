import type { LocalizedText } from "./localized-text.js";
import { SHARED_MESSAGES } from "./messages.js";
import { fail, succeed, type Result } from "./result.js";

const TRUE_TEXT = "true";
const FLAG_TEXTS: readonly string[] = [TRUE_TEXT, "false"];

// Um valor lógico escrito por uma pessoa, só nas duas formas do JavaScript: nada de "sim", "1" ou "on".
export function parseFlag(text: string): Result<boolean, LocalizedText> {
    return FLAG_TEXTS.includes(text) ? succeed(text === TRUE_TEXT) : fail(SHARED_MESSAGES.invalidFlag(text));
}
