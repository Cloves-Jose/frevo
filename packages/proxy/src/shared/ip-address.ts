import { isIP } from "node:net";
import type { LocalizedText } from "./localized-text.js";
import { SHARED_MESSAGES } from "./messages.js";
import { fail, succeed, type Result } from "./result.js";

const NOT_AN_IP = 0;

// Um nome de host não serve: o sistema o resolveria para um endereço que a pessoa não vê.
export function parseIpAddress(text: string): Result<string, LocalizedText> {
    return isIP(text) === NOT_AN_IP ? fail(SHARED_MESSAGES.invalidIpAddress(text)) : succeed(text);
}
