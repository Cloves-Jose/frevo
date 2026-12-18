import type { Locale } from "@frevo/events";
import type { LocalizedText } from "./localized-text.js";
import { SHARED_MESSAGES } from "./messages.js";
import { fail, succeed, type Result } from "./result.js";

export const LOG_LEVEL = {
    DEBUG: "debug",
    INFO: "info",
    WARN: "warn",
    ERROR: "error",
} as const;

export type LogLevel = (typeof LOG_LEVEL)[keyof typeof LOG_LEVEL];

// Em ordem de gravidade: o nível escolhido mostra os dele e os mais graves.
const SEVERITY: Readonly<Record<LogLevel, number>> = { debug: 0, info: 1, warn: 2, error: 3 };
const LEVEL_NAMES: readonly string[] = Object.values(LOG_LEVEL);

// Os dados de uma linha, para quem a lê com uma ferramenta: o requestId que a correlaciona, o status, a duração.
// Um valor pode vir em todos os idiomas, como a mensagem; a linha escrita leva só o escolhido.
export type LogValue = string | number;
export type LogFields = Readonly<Record<string, LogValue | LocalizedText | undefined>>;
export type WrittenFields = Readonly<Record<string, LogValue | undefined>>;

export interface LogEntry {
    time: Date;
    level: LogLevel;
    message: string;
    fields: WrittenFields;
}

// As duas saídas de um processo: a padrão e a de erros.
export const LOG_STREAM = {
    STANDARD: "standard",
    ERROR: "error",
} as const;

export type LogStream = (typeof LOG_STREAM)[keyof typeof LOG_STREAM];

// Como uma linha é escrita (texto para uma pessoa, JSON para uma ferramenta) e em qual saída.
export interface LogFormat {
    serialize(entry: LogEntry): string;
    chooseStream(level: LogLevel): LogStream;
}

export function isAtLeast(level: LogLevel, minimum: LogLevel): boolean {
    return SEVERITY[level] >= SEVERITY[minimum];
}

export function isWarningOrWorse(level: LogLevel): boolean {
    return isAtLeast(level, LOG_LEVEL.WARN);
}

export function translateFields(fields: LogFields, locale: Locale): WrittenFields {
    return Object.fromEntries(Object.entries(fields).map(([name, value]) => [name, typeof value === "object" ? value[locale] : value]));
}

export function parseLogLevel(text: string): Result<LogLevel, LocalizedText> {
    return isLogLevel(text) ? succeed(text) : fail(SHARED_MESSAGES.unknownLogLevel(text, LEVEL_NAMES));
}

function isLogLevel(text: string): text is LogLevel {
    return LEVEL_NAMES.includes(text);
}
