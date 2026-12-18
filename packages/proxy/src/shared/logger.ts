import { FALLBACK_LOCALE, type Locale } from "@frevo/events";
import { SYSTEM_WALL_CLOCK, type WallClock } from "./clock.js";
import {
    isAtLeast,
    LOG_LEVEL,
    LOG_STREAM,
    translateFields,
    type LogFields,
    type LogFormat,
    type LogLevel,
    type LogStream,
} from "./log-entry.js";
import { LocalizedError, mapText, type LocalizedText } from "./localized-text.js";
import { findLogFormat, LOG_FORMAT_NAME, type LogFormatName } from "./log-formats.js";

// Quem escreve no log: o módulo diz o que aconteceu, em todos os idiomas e com os dados em campos; o
// idioma, o formato e o nível mínimo foram escolhidos na partida, e o módulo não sabe quais são.
export interface Logger {
    debug(message: LocalizedText, fields?: LogFields): void;
    info(message: LocalizedText, fields?: LogFields): void;
    warn(message: LocalizedText, fields?: LogFields): void;
    error(message: LocalizedText, fields?: LogFields): void;
}

// O que a pessoa escolhe na linha de comando.
export interface LogOptions {
    format: LogFormatName;
    level: LogLevel;
    locale: Locale;
}

// O que vem do ambiente, e os testes trocam: o horário de cada linha e para onde ela vai.
export interface LogEnvironment {
    wallClock: WallClock;
    output: Readonly<Record<LogStream, (line: string) => void>>;
}

// O padrão: texto para o terminal, sem o detalhe de cada conexão.
export const DEFAULT_LOG_OPTIONS: LogOptions = { format: LOG_FORMAT_NAME.TEXT, level: LOG_LEVEL.INFO, locale: FALLBACK_LOCALE };

// Pelo console, e não direto no process.stdout: assim os testes o silenciam como silenciam o resto.
export const CONSOLE_ENVIRONMENT: LogEnvironment = {
    wallClock: SYSTEM_WALL_CLOCK,
    output: { [LOG_STREAM.STANDARD]: (line) => console.log(line), [LOG_STREAM.ERROR]: (line) => console.error(line) },
};

const NO_FIELDS: LogFields = {};

export function createLogger(options: LogOptions, environment: LogEnvironment = CONSOLE_ENVIRONMENT): Logger {
    return new StructuredLogger({ format: findLogFormat(options.format), level: options.level, locale: options.locale, environment });
}

// Um logger que acrescenta os mesmos campos a toda linha: o requestId de uma requisição, por exemplo.
export function withFields(logger: Logger, bound: LogFields): Logger {
    return {
        debug: (message, fields) => logger.debug(message, { ...bound, ...fields }),
        info: (message, fields) => logger.info(message, { ...bound, ...fields }),
        warn: (message, fields) => logger.warn(message, { ...bound, ...fields }),
        error: (message, fields) => logger.error(message, { ...bound, ...fields }),
    };
}

// Uma falha inesperada, como campos: a mensagem, e o stack trace para quem for depurar.
export function describeError(error: unknown): LogFields {
    if (error instanceof LocalizedError) {
        return { error: error.text, stack: translateStack(error) };
    }
    return error instanceof Error ? { error: error.message, stack: error.stack } : { error: String(error) };
}

// O stack trace começa pela mensagem do Error, que é a em inglês.
function translateStack({ message, stack = message, text }: LocalizedError): LocalizedText {
    return mapText(text, (translation) => stack.replace(message, () => translation));
}

interface LoggerSettings {
    format: LogFormat;
    level: LogLevel;
    locale: Locale;
    environment: LogEnvironment;
}

// O que aconteceu, antes de ter um horário e um idioma.
interface LoggedFact {
    level: LogLevel;
    message: LocalizedText;
    fields: LogFields;
}

class StructuredLogger implements Logger {
    constructor(private readonly settings: LoggerSettings) {}

    debug(message: LocalizedText, fields = NO_FIELDS): void {
        this.writeEntry({ level: LOG_LEVEL.DEBUG, message, fields });
    }

    info(message: LocalizedText, fields = NO_FIELDS): void {
        this.writeEntry({ level: LOG_LEVEL.INFO, message, fields });
    }

    warn(message: LocalizedText, fields = NO_FIELDS): void {
        this.writeEntry({ level: LOG_LEVEL.WARN, message, fields });
    }

    error(message: LocalizedText, fields = NO_FIELDS): void {
        this.writeEntry({ level: LOG_LEVEL.ERROR, message, fields });
    }

    private writeEntry({ level, message, fields }: LoggedFact): void {
        if (this.isHidden(level)) {
            return;
        }
        const { format, locale, environment } = this.settings;
        const line = format.serialize({ level, message: message[locale], fields: translateFields(fields, locale), time: environment.wallClock() });
        environment.output[format.chooseStream(level)](line);
    }

    private isHidden(level: LogLevel): boolean {
        return !isAtLeast(level, this.settings.level);
    }
}

// No fim do arquivo: uma classe, ao contrário de uma função, só existe depois da sua declaração.
export const DEFAULT_LOGGER: Logger = createLogger(DEFAULT_LOG_OPTIONS);
