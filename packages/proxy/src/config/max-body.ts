import { parseByteSize } from "../shared/byte-size.js";
import { fail, succeed, type Result } from "../shared/result.js";

// O corpo da requisição fica inteiro na memória antes de ser encaminhado: sem um teto, um upload só ocuparia boa parte
// dela.
const MAX_CONFIGURABLE_BYTES = 50 * 1024 ** 2;

export function parseMaxBody(text: string): Result<number, string> {
    const size = parseByteSize(text);
    return size.ok && size.value > MAX_CONFIGURABLE_BYTES ? fail(describeTooLarge(text)) : size;
}

function describeTooLarge(text: string): string {
    return `Tamanho grande demais: "${text}". O máximo é 50mb, porque o corpo fica na memória até ser encaminhado`;
}
