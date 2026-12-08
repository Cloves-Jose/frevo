import { createPrefixStripper, type PathRewrite } from "../../src/proxy/path-rewrite.js";

// Para os testes que precisam de uma reescrita pronta: um prefixo inválido aqui é erro do próprio teste.
export function stripperOf(prefix: string): PathRewrite {
  const stripper = createPrefixStripper(prefix);
  if (!stripper.ok) {
    throw new Error(`Prefixo inválido no teste: ${stripper.error}`);
  }
  return stripper.value;
}
