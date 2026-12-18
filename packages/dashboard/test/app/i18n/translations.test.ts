import { describe, expect, it } from "vitest";

import { TRAFFIC_MESSAGES } from "../../../src/entities/traffic/i18n";
import { EXCHANGE_MESSAGES } from "../../../src/pages/exchange/i18n";
import { HOME_MESSAGES } from "../../../src/pages/home/i18n";
import { NOT_FOUND_MESSAGES } from "../../../src/pages/not-found/i18n/messages";
import { TRAFFIC_PAGE_MESSAGES } from "../../../src/pages/traffic/i18n";
import { LOCALE, type Locale, type Localized } from "../../../src/shared/i18n";
import { APP_SIDEBAR_MESSAGES } from "../../../src/widgets/app-sidebar/i18n/messages";

const DICTIONARIES: Readonly<Record<string, Localized<object>>> = {
  "entities/traffic": TRAFFIC_MESSAGES,
  "pages/exchange": EXCHANGE_MESSAGES,
  "pages/home": HOME_MESSAGES,
  "pages/not-found": NOT_FOUND_MESSAGES,
  "pages/traffic": TRAFFIC_PAGE_MESSAGES,
  "widgets/app-sidebar": APP_SIDEBAR_MESSAGES,
};
// Os termos que se escrevem igual em português e em inglês.
const SHARED_WITH_ENGLISH = new Set(["Backend", "Backends", "backend", "Proxy", "proxy", "Status", "Streams", "Bytes"]);
const PORTUGUESE_LETTER = /[ãõç]/;

interface Text {
  path: string;
  text: string;
}

// Os textos fixos de um dicionário, com o caminho de cada um. As frases montadas por uma função ficam de fora: sem os
// argumentos, não há texto a conferir, e os testes das telas as cobrem.
function textsOf(messages: object, path = ""): Text[] {
  return Object.entries(messages).flatMap(([key, value]) => {
    if (typeof value === "string") return [{ path: `${path}${key}`, text: value }];
    return typeof value === "object" && value !== null ? textsOf(value, `${path}${key}.`) : [];
  });
}

function allTextsIn(locale: Locale): Text[] {
  return Object.entries(DICTIONARIES).flatMap(([name, messages]) => textsOf(messages[locale], `${name}: `));
}

// O TypeScript garante que nenhum texto falta; estes testes, que ele não ficou por traduzir.
describe("traduções do painel", () => {
  it("têm os mesmos textos em todos os idiomas", () => {
    const paths = allTextsIn(LOCALE.PT_BR).map(({ path }) => path);

    for (const locale of Object.values(LOCALE)) expect(allTextsIn(locale).map(({ path }) => path).sort()).toEqual(paths.toSorted());
  });

  it("não deixam um texto em português no inglês", () => {
    const portuguese = new Map(allTextsIn(LOCALE.PT_BR).map(({ path, text }) => [path, text]));
    const untranslated = allTextsIn(LOCALE.EN).filter(({ path, text }) => text === portuguese.get(path) && !SHARED_WITH_ENGLISH.has(text));

    expect(untranslated).toEqual([]);
  });

  it("não deixam um texto em português no espanhol", () => {
    expect(allTextsIn(LOCALE.ES).filter(({ text }) => PORTUGUESE_LETTER.test(text))).toEqual([]);
  });
});
