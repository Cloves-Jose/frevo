import { describe, expect, it } from "vitest";
import { findBrokenLinks, findRelativeLinks, listDocuments, outlineOf, readDocument } from "./markdown.ts";

const NPM_README = "README.md";
// Um arquivo por idioma; a primeira versão é a que as outras traduzem.
const TRANSLATED_FILES = [
  { original: NPM_README, translations: ["README.pt-BR.md", "README.es.md"] },
  { original: "docs/guide.md", translations: ["docs/guia.md", "docs/guia.es.md"] },
  { original: "docs/vite-proxy.md", translations: ["docs/proxy-do-vite.md", "docs/proxy-de-vite.md"] },
];
// Os idiomas no mesmo arquivo, um depois do outro.
const FILES_WITH_EVERY_LANGUAGE = ["CONTRIBUTING.md", "SECURITY.md"];
const LANGUAGE_SEPARATOR = "\n---\n";
const LANGUAGE_COUNT = 3;
const DECISIONS_FOLDER = "docs/decisoes";
const OTHER_FILES = [
  "CHANGELOG.md",
  "CLAUDE.md",
  "packages/proxy/CLAUDE.md",
  "packages/dashboard/CLAUDE.md",
  "benchmarks/README.md",
  "docs/artigo.md",
  "docs/historico.md",
  ...listDocuments(DECISIONS_FOLDER),
];

const TRANSLATIONS = TRANSLATED_FILES.flatMap(({ original, translations }) => translations.map((translation) => ({ original, translation })));
const EVERY_FILE = [
  ...TRANSLATED_FILES.flatMap(({ original, translations }) => [original, ...translations]),
  ...FILES_WITH_EVERY_LANGUAGE,
  ...OTHER_FILES,
];

describe("a documentação", () => {
  it.each(TRANSLATIONS)("$translation tem as mesmas partes do $original", ({ original, translation }) => {
    expect(outlineOf(readDocument(translation))).toEqual(outlineOf(readDocument(original)));
  });

  it.each(FILES_WITH_EVERY_LANGUAGE)("%s tem as mesmas partes em cada idioma", (file) => {
    const [original = "", ...translations] = readDocument(file).split(LANGUAGE_SEPARATOR);

    expect(translations).toHaveLength(LANGUAGE_COUNT - 1);
    translations.forEach((translation) => expect(outlineOf(translation)).toEqual(outlineOf(original)));
  });

  it.each(EVERY_FILE)("%s não tem links quebrados para o repositório", (file) => {
    expect(findBrokenLinks(file)).toEqual([]);
  });

  it("o README do npm não tem links relativos, que lá não levariam a lugar nenhum", () => {
    expect(findRelativeLinks(NPM_README)).toEqual([]);
  });
});
