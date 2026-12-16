import { copyFileSync, existsSync } from "node:fs";
import path from "node:path";
import { DIST_DIRECTORY, EMBEDDED_EVENTS_DIRECTORY, PACKAGE_DIRECTORY, REPOSITORY_DIRECTORY } from "./package-paths.ts";

const FAILURE_EXIT_CODE = 1;
// O que só um build completo, o da raiz, deixa pronto.
const BUILD_RESULTS: readonly string[] = [
    path.join(DIST_DIRECTORY, "index.js"),
    path.join(DIST_DIRECTORY, EMBEDDED_EVENTS_DIRECTORY, "index.js"),
    path.join(PACKAGE_DIRECTORY, "dashboard-ui", "index.html"),
];
// O npm só empacota o que está na pasta do pacote, e os dois são do repositório inteiro.
const REPOSITORY_FILES: readonly string[] = ["README.md", "LICENSE"];

// Roda antes de todo npm pack e npm publish: sem o painel ou o formato dos eventos, o pacote sairia quebrado.
const missing = BUILD_RESULTS.filter((file) => !existsSync(file));
if (missing.length > 0) {
    console.error(`O pacote não está compilado. Rode npm run build na raiz do repositório. Falta: ${missing.join(", ")}`);
    process.exit(FAILURE_EXIT_CODE);
}
REPOSITORY_FILES.forEach((name) => copyFileSync(path.join(REPOSITORY_DIRECTORY, name), path.join(PACKAGE_DIRECTORY, name)));
