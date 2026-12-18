import { LOG_LEVEL, translateFields, type LogFields, type LogLevel, type WrittenFields } from "../../src/shared/log-entry.js";
import type { LocalizedText } from "../../src/shared/localized-text.js";
import type { Logger } from "../../src/shared/logger.js";
import { TEST_LOCALE } from "./language.js";

export interface LoggedLine {
  level: LogLevel;
  message: string;
  fields: WrittenFields;
}

// Guarda o que foi logado, na ordem, para o teste conferir o nível, a mensagem e os campos, sem passar pelo formato;
// no idioma dos testes.
export class LogBook implements Logger {
  readonly lines: LoggedLine[] = [];

  debug(message: LocalizedText, fields: LogFields = {}): void {
    this.write(LOG_LEVEL.DEBUG, message, fields);
  }

  info(message: LocalizedText, fields: LogFields = {}): void {
    this.write(LOG_LEVEL.INFO, message, fields);
  }

  warn(message: LocalizedText, fields: LogFields = {}): void {
    this.write(LOG_LEVEL.WARN, message, fields);
  }

  error(message: LocalizedText, fields: LogFields = {}): void {
    this.write(LOG_LEVEL.ERROR, message, fields);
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

  private write(level: LogLevel, message: LocalizedText, fields: LogFields): void {
    this.lines.push({ level, message: message[TEST_LOCALE], fields: translateFields(fields, TEST_LOCALE) });
  }
}
