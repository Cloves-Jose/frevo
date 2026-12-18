import { parseByteSize } from "../shared/byte-size.js";
import type { LocalizedText } from "../shared/localized-text.js";
import { fail, succeed, type Result } from "../shared/result.js";
import { CONFIG_MESSAGES } from "./messages.js";

// O corpo da requisição fica inteiro na memória antes de ser encaminhado: sem um teto, um upload só ocuparia boa parte
// dela.
const MAX_CONFIGURABLE_BYTES = 50 * 1024 ** 2;

export function parseMaxBody(text: string): Result<number, LocalizedText> {
    const size = parseByteSize(text);
    return size.ok && size.value > MAX_CONFIGURABLE_BYTES ? fail(CONFIG_MESSAGES.bodyLimitTooLarge(text)) : size;
}
