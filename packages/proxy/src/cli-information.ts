import type { Locale } from "@frevo/events";
import { readFileSync } from "node:fs";
import { FLAG_HELP, HELP_FLAG, HELP_INTRODUCTION, VERSION_FLAG } from "./cli-messages.js";

// Na mesma distância do src/ e do dist/.
const PACKAGE_FILE = new URL("../package.json", import.meta.url);
const COLUMN_GAP = 2;

const NO_VALUE = "";

const ANSWERS: ReadonlyMap<string, (locale: Locale) => string> = new Map([
    [`--${HELP_FLAG}`, describeHelp],
    ["-h", describeHelp],
    [`--${VERSION_FLAG}`, readVersion],
    ["-v", readVersion],
]);

// O texto pedido com --help ou --version, que valem sobre o resto da linha, mesmo com um erro nela; ausente quando ela
// pede para iniciar o frevo.
export function answerInformationRequest(args: readonly string[], locale: Locale): string | undefined {
    const request = args.find((argument) => ANSWERS.has(argument));
    return request === undefined ? undefined : ANSWERS.get(request)?.(locale);
}

function describeHelp(locale: Locale): string {
    const rows = Object.entries(FLAG_HELP).map(([flag, { value, description }]) => ({
        usage: `--${flag} ${value?.[locale] ?? NO_VALUE}`,
        description: description[locale],
    }));
    const width = Math.max(...rows.map(({ usage }) => usage.length)) + COLUMN_GAP;
    return [HELP_INTRODUCTION[locale], ...rows.map(({ usage, description }) => `  ${usage.padEnd(width)}${description}`)].join("\n");
}

function readVersion(): string {
    const { version } = JSON.parse(readFileSync(PACKAGE_FILE, "utf8")) as { version: string };
    return version;
}
