import { describe, expect, it } from "vitest";
import { shouldKeepAlive } from "../../src/http/keep-alive.js";
import type { HttpRequest } from "../../src/http/request.js";

describe("shouldKeepAlive", () => {
  describe("em HTTP/1.1, persistente por padrão", () => {
    it.each([
      { scenario: "sem cabeçalho Connection", connection: undefined, expected: true },
      { scenario: "com Connection: keep-alive", connection: "keep-alive", expected: true },
      { scenario: "com outra opção que não fala de fechar", connection: "Upgrade", expected: true },
      { scenario: "com Connection: close", connection: "close", expected: false },
      { scenario: "com close em maiúsculas", connection: "Close", expected: false },
      { scenario: "com close no meio de uma lista", connection: "Upgrade,  close", expected: false },
    ])("$scenario → $expected", ({ connection, expected }) => {
      expect(shouldKeepAlive(requestWith("HTTP/1.1", connection))).toBe(expected);
    });

    it("trata versões menores mais novas como HTTP/1.1", () => {
      expect(shouldKeepAlive(requestWith("HTTP/1.9", undefined))).toBe(true);
    });
  });

  describe("em HTTP/1.0, que fecha por padrão", () => {
    it.each([
      { scenario: "sem cabeçalho Connection", connection: undefined, expected: false },
      { scenario: "com Connection: keep-alive", connection: "keep-alive", expected: true },
      { scenario: "com Keep-Alive em maiúsculas", connection: "Keep-Alive", expected: true },
      { scenario: "com Connection: close", connection: "close", expected: false },
      { scenario: "com keep-alive e close ao mesmo tempo, em que close prevalece", connection: "keep-alive, close", expected: false },
    ])("$scenario → $expected", ({ connection, expected }) => {
      expect(shouldKeepAlive(requestWith("HTTP/1.0", connection))).toBe(expected);
    });
  });
});

function requestWith(version: string, connection: string | undefined): HttpRequest {
  const headers = new Map<string, string>();
  if (connection !== undefined) {
    headers.set("connection", connection);
  }

  return { method: "GET", target: "/", version, headers, body: Buffer.alloc(0) };
}
