import type { LocalizedText } from "./localized-text.js";
import { LOG_STREAM, isWarningOrWorse, type LogEntry, type LogFormat, type LogLevel, type LogStream } from "./log-entry.js";
import { SHARED_MESSAGES } from "./messages.js";
import { fail, succeed, type Result } from "./result.js";

export const LOG_FORMAT_NAME = {
    TEXT: "text",
    JSON: "json",
} as const;

export type LogFormatName = (typeof LOG_FORMAT_NAME)[keyof typeof LOG_FORMAT_NAME];

// O campo que liga as linhas de uma mesma requisição, no frevo e no backend: o único que o texto mostra além da
// mensagem, que já diz o resto a quem lê.
const CORRELATION_FIELD = "requestId";
const CORRELATION_LABEL = "req=";
const STACK_FIELD = "stack";
const LEVEL_WIDTH = "ERROR".length;
const FIELD_SEPARATOR = "  ";
const LINE_BREAK = "\n";
const TIME_DIGITS = 2;
const MILLISECOND_DIGITS = 3;
const FORMAT_NAMES: readonly string[] = Object.values(LOG_FORMAT_NAME);

// Para o terminal: o horário local, o nível alinhado e a mensagem; avisos e erros na saída de erros, como o console.
const TEXT_FORMAT: LogFormat = {
    serialize: (entry) => [serializeTextLine(entry), ...listStack(entry)].join(LINE_BREAK),
    chooseStream: (level) => (isWarningOrWorse(level) ? LOG_STREAM.ERROR : LOG_STREAM.STANDARD),
};

// JSON Lines, para ferramentas (jq, Loki, Datadog): um objeto por linha, com campos fixos, tudo na saída padrão.
const JSON_FORMAT: LogFormat = {
    serialize: ({ time, level, message, fields }) => JSON.stringify({ time: time.toISOString(), level, msg: message, ...fields }),
    chooseStream: (): LogStream => LOG_STREAM.STANDARD,
};

const LOG_FORMATS: Readonly<Record<LogFormatName, LogFormat>> = { text: TEXT_FORMAT, json: JSON_FORMAT };

export function findLogFormat(name: LogFormatName): LogFormat {
    return LOG_FORMATS[name];
}

export function parseLogFormat(text: string): Result<LogFormatName, LocalizedText> {
    return isLogFormatName(text) ? succeed(text) : fail(SHARED_MESSAGES.unknownLogFormat(text, FORMAT_NAMES));
}

function isLogFormatName(text: string): text is LogFormatName {
    return FORMAT_NAMES.includes(text);
}

function serializeTextLine({ time, level, message, fields }: LogEntry): string {
    const line = [serializeClockTime(time), serializeLevel(level), message].join(" ");
    const correlation = fields[CORRELATION_FIELD];
    return correlation === undefined ? line : line + FIELD_SEPARATOR + CORRELATION_LABEL + correlation;
}

// O stack trace, numa falha inesperada, vem nas linhas de baixo, como o console o mostraria.
function listStack({ fields }: LogEntry): string[] {
    const stack = fields[STACK_FIELD];
    return stack === undefined ? [] : [String(stack)];
}

function serializeClockTime(time: Date): string {
    const parts = [time.getHours(), time.getMinutes(), time.getSeconds()].map((part) => padNumber(part, TIME_DIGITS));
    return parts.join(":") + "." + padNumber(time.getMilliseconds(), MILLISECOND_DIGITS);
}

function serializeLevel(level: LogLevel): string {
    return level.toUpperCase().padEnd(LEVEL_WIDTH);
}

function padNumber(value: number, digits: number): string {
    return String(value).padStart(digits, "0");
}
