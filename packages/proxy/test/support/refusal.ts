import type { Refusal } from "../../src/http/refusal.js";
import { STATUS_CODE } from "../../src/http/status.js";
import { untranslated } from "./language.js";

// 192.0.2.0/24 é reservado para documentação e testes (RFC 5737).
export const REFUSED_CLIENT = { remoteAddress: "192.0.2.10" };

// Uma requisição malformada que chegou inteira de uma vez; o teste troca o que lhe interessa.
export function buildRefusal(overrides: Partial<Refusal> = {}): Refusal {
  return {
    error: { status: STATUS_CODE.BAD_REQUEST, message: untranslated("Request line malformada") },
    received: Buffer.from("LIXO\r\n\r\n"),
    connection: REFUSED_CLIENT,
    waitedMs: 0,
    ...overrides,
  };
}
