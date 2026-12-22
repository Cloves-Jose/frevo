import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const REPOSITORY = fileURLToPath(new URL("..", import.meta.url));
// Como o README em inglês, que também vai no npm, aponta para os arquivos do repositório.
const REPOSITORY_URL = /^https:\/\/(github\.com\/Cloves-Jose\/frevo\/blob|raw\.githubusercontent\.com\/Cloves-Jose\/frevo)\/main\//;
const CODE_BLOCK = /^```.*?^```$/gms;
const HEADING = /^(#+) (.+)$/gm;
const LINK = /\]\(([^)]+)\)/g;

// O que as versões de um documento precisam ter em comum, em qualquer idioma.
export interface Outline {
  headings: number[];
  codeBlocks: number;
  tableRows: number;
  listItems: number;
  options: string[];
}

export function readDocument(file: string): string {
  return readFileSync(path.join(REPOSITORY, file), "utf8").replaceAll("\r\n", "\n");
}

export function listDocuments(folder: string): string[] {
  return readdirSync(path.join(REPOSITORY, folder)).map((file) => `${folder}/${file}`);
}

export function outlineOf(text: string): Outline {
  const prose = text.replace(CODE_BLOCK, "");
  return {
    headings: levelsFromTop([...prose.matchAll(HEADING)].map(([, marks = ""]) => marks.length)),
    codeBlocks: text.match(CODE_BLOCK)?.length ?? 0,
    tableRows: prose.match(/^\|/gm)?.length ?? 0,
    listItems: prose.match(/^- /gm)?.length ?? 0,
    options: [...new Set(text.match(/--[a-z][a-z-]+/g))].sort(),
  };
}

// Relativos ao primeiro: num arquivo com vários idiomas, as traduções ficam um nível abaixo.
function levelsFromTop(levels: readonly number[]): number[] {
  const [top = 0] = levels;
  return levels.map((level) => level - top);
}

// Os links para o próprio repositório que não levam a um arquivo, ou a um título dele.
export function findBrokenLinks(file: string): string[] {
  return listLinks(file).filter((link) => isInRepository(link) && !leadsSomewhere(file, link));
}

export function findRelativeLinks(file: string): string[] {
  return listLinks(file).filter((link) => !link.startsWith("https://"));
}

function listLinks(file: string): string[] {
  return [...readDocument(file).matchAll(LINK)].map(([, link = ""]) => link);
}

function isInRepository(link: string): boolean {
  return REPOSITORY_URL.test(link) || !/^https?:/.test(link);
}

function leadsSomewhere(file: string, link: string): boolean {
  const [target = "", anchor] = link.replace(REPOSITORY_URL, "").split("#");
  const folder = REPOSITORY_URL.test(link) ? "" : path.dirname(file);
  const destination = target === "" ? file : path.join(folder, target);
  return existsSync(path.join(REPOSITORY, destination)) && (anchor === undefined || anchorsOf(destination).includes(anchor));
}

// Como o GitHub os cria: em minúsculas, sem pontuação e com hífens no lugar dos espaços.
function anchorsOf(file: string): string[] {
  const headings = readDocument(file).replace(CODE_BLOCK, "").matchAll(HEADING);
  return [...headings].map(([, , title = ""]) => title.toLowerCase().replace(/[^\p{L}\p{N}_\- ]/gu, "").replaceAll(" ", "-"));
}
