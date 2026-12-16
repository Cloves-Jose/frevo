import { isIP } from "node:net";
import { fail, succeed, type Result } from "./result.js";

const NOT_AN_IP = 0;

// Um nome de host não serve: o sistema o resolveria para um endereço que a pessoa não vê.
export function parseIpAddress(text: string): Result<string, string> {
    return isIP(text) === NOT_AN_IP ? fail(`Endereço IP inválido: "${text}". Use, por exemplo, 127.0.0.1 ou 0.0.0.0`) : succeed(text);
}
