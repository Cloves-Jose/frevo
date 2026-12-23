import { readFileSync } from "node:fs";

// O Claude Code entrega a chamada da ferramenta como JSON na entrada padrão.
export function readHookInput() {
  return JSON.parse(readFileSync(0, "utf8"));
}

// O código 2 devolve o motivo ao Claude: antes da ferramenta, também a impede de rodar.
export function sendToClaude(message) {
  process.stderr.write(`${message}\n`);
  process.exitCode = 2;
}
