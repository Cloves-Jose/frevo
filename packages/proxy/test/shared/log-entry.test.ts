import { describe, expect, it } from "vitest";
import { isAtLeast, LOG_LEVEL, parseLogLevel } from "../../src/shared/log-entry.js";
import { saying } from "../support/language.js";

describe("isAtLeast", () => {
  it("compara os níveis pela gravidade", () => {
    expect([isAtLeast(LOG_LEVEL.WARN, LOG_LEVEL.INFO), isAtLeast(LOG_LEVEL.INFO, LOG_LEVEL.INFO), isAtLeast(LOG_LEVEL.DEBUG, LOG_LEVEL.INFO)]).toEqual([
      true,
      true,
      false,
    ]);
  });
});

describe("parseLogLevel", () => {
  it("aceita os quatro níveis", () => {
    expect(["debug", "info", "warn", "error"].map(parseLogLevel).every((result) => result.ok)).toBe(true);
  });

  it("recusa outro nível, dizendo quais existem", () => {
    expect(parseLogLevel("trace")).toEqual({ ok: false, error: saying('Nível de log desconhecido: "trace". Use debug, info, warn, error') });
  });
});
