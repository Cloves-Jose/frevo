import { SYSTEM_WALL_CLOCK, type WallClock } from "./clock.js";
import { isAtLeast, LOG_LEVEL, LOG_STREAM, type LogEntry, type LogFields, type LogFormat, type LogLevel, type LogStream } from "./log-entry.js";
import { findLogFormat, LOG_FORMAT_NAME, type LogFormatName } from "./log-formats.js";

// Quem escreve no log: o módulo diz o que aconteceu, com os dados em campos; o formato e o nível mínimo foram
// escolhidos na partida, e o módulo não sabe quais são.
export interface Logger {
    debug(message: string, fields?: LogFields): void;
    info(message: string, fields?: LogFields): void;
    warn(message: string, fields?: LogFields): void;
    error(message: string, fields?: LogFields): void;
}

// O que a pessoa escolhe na linha de comando.
export interface LogOptions {
    format: LogFormatName;
    level: LogLevel;
}

// O que vem do ambiente, e os testes trocam: o horário de cada linha e para onde ela vai.
export interface LogEnvironment {
    wallClock: WallClock;
    output: Readonly<Record<LogStream, (line: string) => void>>;
}

// O padrão: texto para o terminal, sem o detalhe de cada conexão.
export const DEFAULT_LOG_OPTIONS: LogOptions = { format: LOG_FORMAT_NAME.TEXT, level: LOG_LEVEL.INFO };

// Pelo console, e não direto no process.stdout: assim os testes o silenciam como silenciam o resto.
export const CONSOLE_ENVIRONMENT: LogEnvironment = {
    wallClock: SYSTEM_WALL_CLOCK,
    output: { [LOG_STREAM.STANDARD]: (line) => console.log(line), [LOG_STREAM.ERROR]: (line) => console.error(line) },
};

const NO_FIELDS: LogFields = {};

export function createLogger(options: LogOptions, environment: LogEnvironment = CONSOLE_ENVIRONMENT): Logger {
    return new StructuredLogger({ format: findLogFormat(options.format), level: options.level, environment });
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
    return error instanceof Error ? { error: error.message, stack: error.stack } : { error: String(error) };
}

interface LoggerSettings {
    format: LogFormat;
    level: LogLevel;
    environment: LogEnvironment;
}

class StructuredLogger implements Logger {
    constructor(private readonly settings: LoggerSettings) {}

    debug(message: string, fields = NO_FIELDS): void {
        this.writeEntry({ level: LOG_LEVEL.DEBUG, message, fields });
    }

    info(message: string, fields = NO_FIELDS): void {
        this.writeEntry({ level: LOG_LEVEL.INFO, message, fields });
    }

    warn(message: string, fields = NO_FIELDS): void {
        this.writeEntry({ level: LOG_LEVEL.WARN, message, fields });
    }

    error(message: string, fields = NO_FIELDS): void {
        this.writeEntry({ level: LOG_LEVEL.ERROR, message, fields });
    }

    private writeEntry(entry: Omit<LogEntry, "time">): void {
        if (this.isHidden(entry.level)) {
            return;
        }
        const { format, environment } = this.settings;
        const line = format.serialize({ ...entry, time: environment.wallClock() });
        environment.output[format.chooseStream(entry.level)](line);
    }

    private isHidden(level: LogLevel): boolean {
        return !isAtLeast(level, this.settings.level);
    }
}

// No fim do arquivo: uma classe, ao contrário de uma função, só existe depois da sua declaração.
export const DEFAULT_LOGGER: Logger = createLogger(DEFAULT_LOG_OPTIONS);
