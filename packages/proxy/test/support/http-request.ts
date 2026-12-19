import { CRLF, HEAD_TERMINATOR } from "../../src/http/constants.js";
import type { HttpRequest } from "../../src/http/request.js";
import { decodePathSegments, parseTarget } from "../../src/http/target.js";

interface RequestOverrides {
  method?: string;
  target?: string;
  version?: string;
  headers?: Record<string, string>;
  body?: string;
}

// Obrigatório no HTTP/1.1 (RFC 9112 §3.2): sem ele, toda requisição 1.1 completa seria recusada com 400.
export const HOST = "Host: localhost";

// Monta os bytes de uma requisição como chegariam pelo socket: linhas da cabeça, linha vazia e corpo.
export function rawRequest(headLines: string[], body = ""): Buffer {
  return Buffer.from(headLines.join(CRLF) + HEAD_TERMINATOR + body);
}

// Os segmentos como o roteador os entrega a uma rota.
export function expectDecoded(path: string): string[] {
  const segments = decodePathSegments(path);
  if (!segments.ok) {
    throw new Error(`Caminho inválido no teste: ${path}`);
  }
  return segments.value;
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
