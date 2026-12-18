import { LOCALE, type Locale } from "@frevo/events";
import { describe, expect, it } from "vitest";
import { CHAOS_MESSAGES } from "../src/chaos/messages.js";
import { FLAG_HELP, HELP_INTRODUCTION, USAGE } from "../src/cli-messages.js";
import { CONFIG_MESSAGES } from "../src/config/messages.js";
import { DASHBOARD_MESSAGES } from "../src/dashboard/messages.js";
import { HTTP_MESSAGES } from "../src/http/messages.js";
import { FREVO_MESSAGES } from "../src/messages.js";
import { PROXY_MESSAGES } from "../src/proxy/messages.js";
import type { LocalizedText } from "../src/shared/localized-text.js";
import { SHARED_MESSAGES } from "../src/shared/messages.js";
import { TRAFFIC_MESSAGES } from "../src/traffic/messages.js";
import { placeholder } from "./support/placeholder.js";

// O tipo garante que todo idioma tem um texto; aqui se confere que ele foi traduzido, e que diz as mesmas coisas.
const CATALOG = {
  http: HTTP_MESSAGES,
  proxy: PROXY_MESSAGES,
  chaos: CHAOS_MESSAGES,
  config: CONFIG_MESSAGES,
  dashboard: DASHBOARD_MESSAGES,
  shared: SHARED_MESSAGES,
  traffic: TRAFFIC_MESSAGES,
  frevo: FREVO_MESSAGES,
  usage: USAGE,
  help: HELP_INTRODUCTION,
  flags: FLAG_HELP,
};
// Iguais em mais de um idioma de propósito: o valor de uma opção, "perfil" em espanhol, ou nada.
const SAME_IN_SOME_LANGUAGES = /^flags\..+\.value$|^config\.(inProfile|noHint)$/;
const TRANSLATIONS: readonly Locale[] = [LOCALE.EN, LOCALE.ES];
const PORTUGUESE_ONLY = /[ãõçêôâà]|\b(não|uma|você|porta|requisição|resposta em)\b/i;
const PLACEHOLDER = /«[^»]+»/g;

interface NamedMessage {
  name: string;
  text: LocalizedText;
}

function listMessages(name: string, value: unknown): NamedMessage[] {
  if (typeof value === "function") {
    return listMessages(name, value(...Array.from({ length: value.length }, (_, index) => placeholder(`${index}`))));
  }
  if (isMessage(value)) {
    return [{ name, text: value }];
  }
  return Object.entries(value as object).flatMap(([key, child]) => listMessages(`${name}.${key}`, child));
}

function isMessage(value: unknown): value is LocalizedText {
  return typeof value === "object" && value !== null && LOCALE.PT_BR in value;
}

function placeholdersOf(text: string): string[] {
  return [...new Set(text.match(PLACEHOLDER))].sort();
}

const MESSAGES = Object.entries(CATALOG).flatMap(([name, group]) => listMessages(name, group));
const DISTINCT_MESSAGES = MESSAGES.filter(({ name }) => !SAME_IN_SOME_LANGUAGES.test(name));

describe("as mensagens do frevo", () => {
  it.each(DISTINCT_MESSAGES)("$name está traduzida", ({ text }) => {
    expect(text.en).not.toBe(text["pt-BR"]);
    expect(text.es).not.toBe(text.en);
    expect(text.es).not.toBe(text["pt-BR"]);
  });

  it.each(MESSAGES)("$name não tem português nas traduções", ({ text }) => {
    TRANSLATIONS.forEach((locale) => expect(text[locale]).not.toMatch(PORTUGUESE_ONLY));
  });

  it.each(MESSAGES)("$name mostra os mesmos dados em todos os idiomas", ({ text }) => {
    TRANSLATIONS.forEach((locale) => expect(placeholdersOf(text[locale])).toEqual(placeholdersOf(text["pt-BR"])));
  });
});
