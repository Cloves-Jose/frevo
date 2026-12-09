import { LOG_LEVEL, type LogFields, type LogLevel } from "../../src/shared/log-entry.js";
import type { Logger } from "../../src/shared/logger.js";

export interface LoggedLine {
  level: LogLevel;
  message: string;
  fields: LogFields;
}

// Guarda o que foi logado, na ordem, para o teste conferir o nível, a mensagem e os campos, sem passar pelo formato.
export class LogBook implements Logger {
  readonly lines: LoggedLine[] = [];

  debug(message: string, fields: LogFields = {}): void {
    this.lines.push({ level: LOG_LEVEL.DEBUG, message, fields });
  }

  info(message: string, fields: LogFields = {}): void {
    this.lines.push({ level: LOG_LEVEL.INFO, message, fields });
  }

  warn(message: string, fields: LogFields = {}): void {
    this.lines.push({ level: LOG_LEVEL.WARN, message, fields });
  }

  error(message: string, fields: LogFields = {}): void {
    this.lines.push({ level: LOG_LEVEL.ERROR, message, fields });
  }

  at(level: LogLevel): LoggedLine[] {
    return this.lines.filter((line) => line.level === level);
  }

  last(): LoggedLine {
    const line = this.lines.at(-1);
    if (line === undefined) {
      throw new Error("Nada foi logado");
    }
    return line;
  }
}
