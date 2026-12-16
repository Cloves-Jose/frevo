import { cpSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { EMBEDDED_EVENTS_DIRECTORY } from "./package-paths.ts";

const EVENTS_IMPORT = '"@frevo/events"';
const EVENTS_ENTRY = "index.js";
const COMPILED_FILE = /\.(js|d\.ts)$/;

export interface EmbeddingPaths {
    distDirectory: string;
    eventsDirectory: string;
}

// Copia o formato compilado para dentro do dist/ e troca o nome do pacote pelo caminho até a cópia.
export function embedEvents({ distDirectory, eventsDirectory }: EmbeddingPaths): void {
    const embeddedDirectory = path.join(distDirectory, EMBEDDED_EVENTS_DIRECTORY);
    const files = listCompiledFiles(distDirectory);
    cpSync(eventsDirectory, embeddedDirectory, { recursive: true });
    files.forEach((file) => redirectImports(file, path.join(embeddedDirectory, EVENTS_ENTRY)));
}

function listCompiledFiles(directory: string): string[] {
    const names = readdirSync(directory, { recursive: true, encoding: "utf8" });
    return names.filter((name) => COMPILED_FILE.test(name)).map((name) => path.join(directory, name));
}

function redirectImports(file: string, eventsEntry: string): void {
    const content = readFileSync(file, "utf8");
    writeFileSync(file, content.replaceAll(EVENTS_IMPORT, JSON.stringify(importPathTo(eventsEntry, file))));
}

// Um import relativo usa "/", inclusive no Windows, e começa por "./" ou "../".
function importPathTo(target: string, file: string): string {
    const relative = path.relative(path.dirname(file), target).replaceAll(path.sep, "/");
    return relative.startsWith("../") ? relative : `./${relative}`;
}
