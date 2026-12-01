import type { HttpRequest } from "../../src/http/request.js";
import { parseTarget } from "../../src/http/target.js";

interface RequestOverrides {
  method?: string;
  target?: string;
  version?: string;
  headers?: Record<string, string>;
  body?: string;
}

// Monta uma requisição já interpretada, sem passar pelo parser, para testar quem a consome.
export function buildRequest(overrides: RequestOverrides = {}): HttpRequest {
  const { method = "GET", target = "/", version = "HTTP/1.1", headers = {}, body = "" } = overrides;
  const parsedTarget = parseTarget(target);
  if (!parsedTarget.ok) {
    throw new Error(`Alvo inválido no teste: ${parsedTarget.error}`);
  }

  return {
    method,
    target,
    version,
    headers: new Map(Object.entries(headers)),
    body: Buffer.from(body),
    ...parsedTarget.value,
  };
}
