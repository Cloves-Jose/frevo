import { fail, succeed, type Result } from "../shared/result.js";

// De 1% a 100%, sem casas decimais nem zeros à esquerda.
const PERCENTAGE_PATTERN = /^(100|[1-9]\d?)%$/;

export function parsePercentage(text: string): Result<number, string> {
    const [, percent] = PERCENTAGE_PATTERN.exec(text) ?? [];
    return percent === undefined ? fail(`Porcentagem inválida: "${text}". Use um número inteiro de 1% a 100%`) : succeed(Number(percent));
}
