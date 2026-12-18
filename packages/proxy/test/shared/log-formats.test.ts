import { describe, expect, it } from "vitest";
import { LOG_LEVEL, LOG_STREAM, type LogEntry } from "../../src/shared/log-entry.js";
import { findLogFormat, LOG_FORMAT_NAME, parseLogFormat } from "../../src/shared/log-formats.js";
import { saying } from "../support/language.js";

// No horário local, como o terminal mostra: 14:03:12.481 em qualquer fuso.
const LOCAL_TIME = new Date(2026, 11, 9, 14, 3, 12, 481);
// Um dígito em cada parte, para conferir os zeros à esquerda.
const EARLY_TIME = new Date(2026, 11, 9, 7, 5, 9, 4);

function entry(overrides: Partial<LogEntry> = {}): LogEntry {
  return { time: LOCAL_TIME, level: LOG_LEVEL.INFO, message: "GET / → 200 em 12 ms", fields: {}, ...overrides };
}

describe("formato de texto", () => {
  const text = findLogFormat(LOG_FORMAT_NAME.TEXT);

  it("escreve o horário local, o nível alinhado e a mensagem", () => {
    expect(text.serialize(entry())).toBe("14:03:12.481 INFO  GET / → 200 em 12 ms");
  });

  it("completa com zeros as partes do horário", () => {
    expect(text.serialize(entry({ time: EARLY_TIME }))).toMatch(/^07:05:09\.004 /);
  });

  it("acrescenta o requestId, que correlaciona a linha, e só ele dos campos", () => {
    const line = text.serialize(entry({ fields: { requestId: "3f2a", status: 200 } }));

    expect(line).toBe("14:03:12.481 INFO  GET / → 200 em 12 ms  req=3f2a");
  });

  it("põe o stack trace nas linhas de baixo", () => {
    const line = text.serialize(entry({ level: LOG_LEVEL.ERROR, message: "falha", fields: { stack: "Error: x\n    at y" } }));

    expect(line).toBe("14:03:12.481 ERROR falha\nError: x\n    at y");
  });

  it("manda os avisos e os erros para a saída de erros, e o resto para a padrão", () => {
    const streams = [LOG_LEVEL.DEBUG, LOG_LEVEL.INFO, LOG_LEVEL.WARN, LOG_LEVEL.ERROR].map((level) => text.chooseStream(level));

    expect(streams).toEqual([LOG_STREAM.STANDARD, LOG_STREAM.STANDARD, LOG_STREAM.ERROR, LOG_STREAM.ERROR]);
  });
});

describe("formato JSON", () => {
  const json = findLogFormat(LOG_FORMAT_NAME.JSON);

  it("escreve um objeto numa linha, com os campos fixos primeiro e depois os da linha", () => {
    const line = json.serialize(entry({ fields: { requestId: "3f2a", status: 200, backend: undefined } }));

    expect(line).toBe(`{"time":"${LOCAL_TIME.toISOString()}","level":"info","msg":"GET / → 200 em 12 ms","requestId":"3f2a","status":200}`);
  });

  it("escapa as quebras de linha, para cada linha continuar sendo um objeto", () => {
    expect(json.serialize(entry({ fields: { stack: "a\nb" } }))).not.toContain("\n");
  });

  it("manda tudo para a saída padrão, até os erros", () => {
    expect(json.chooseStream(LOG_LEVEL.ERROR)).toBe(LOG_STREAM.STANDARD);
  });
});

describe("parseLogFormat", () => {
  it("aceita text e json", () => {
    expect([parseLogFormat("text"), parseLogFormat("json")]).toEqual([
      { ok: true, value: LOG_FORMAT_NAME.TEXT },
      { ok: true, value: LOG_FORMAT_NAME.JSON },
    ]);
  });

  it("recusa outro formato, dizendo quais existem", () => {
    expect(parseLogFormat("xml")).toEqual({ ok: false, error: saying('Formato de log desconhecido: "xml". Use text ou json') });
  });
});
