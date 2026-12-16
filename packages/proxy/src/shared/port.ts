import { fail, succeed, type Result } from "./result.js";

const PORT_PATTERN = /^[1-9]\d{0,4}$/;
// As portas do TCP têm 16 bits; a 0 pediria uma porta qualquer ao sistema, e ninguém saberia em qual abrir.
const MAX_PORT = 2 ** 16 - 1;

export function parsePort(text: string): Result<number, string> {
    const isPort = PORT_PATTERN.test(text) && Number(text) <= MAX_PORT;
    return isPort ? succeed(Number(text)) : fail(`Porta inválida: "${text}". Use um número de 1 a ${MAX_PORT}`);
}
