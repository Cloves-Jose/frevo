import { createPerLocale, LOCALE, type Locale } from "@frevo/events";
import { expect } from "vitest";
import type { ExplanationOutput } from "../../src/http/handler.js";
import type { LocalizedText } from "../../src/shared/localized-text.js";
import type { Logger } from "../../src/shared/logger.js";

// O idioma das mensagens que os testes conferem; que os outros existem, o tipo garante, e messages.test.ts confere.
export const TEST_LOCALE: Locale = LOCALE.PT_BR;

// Uma mensagem em todos os idiomas, conferida pelo trecho no dos testes.
export function saying(excerpt: string): unknown {
  return expect.objectContaining({ [TEST_LOCALE]: expect.stringContaining(excerpt) });
}

// Um LocalizedError, conferido pelo mesmo trecho.
export function failingWith(excerpt: string): { text: unknown } {
  return { text: saying(excerpt) };
}

// Um texto de exemplo, igual em todos os idiomas, para quem só o repassa.
export function untranslated(text: string): LocalizedText {
  return createPerLocale(() => text);
}

export function explainingTo(logger: Logger): ExplanationOutput {
  return { logger, locale: TEST_LOCALE };
}
