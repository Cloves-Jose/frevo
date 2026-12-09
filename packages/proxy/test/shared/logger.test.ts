import { describe, expect, it } from "vitest";
import { LOG_LEVEL, LOG_STREAM, type LogLevel, type LogStream } from "../../src/shared/log-entry.js";
import { LOG_FORMAT_NAME, type LogFormatName } from "../../src/shared/log-formats.js";
import { createLogger, describeError, withFields, type Logger } from "../../src/shared/logger.js";
import { LogBook } from "../support/log-book.js";

const NOW = new Date("2026-12-09T14:03:12.481Z");

interface WrittenLine {
  stream: LogStream;
  line: string;
}

// Um logger de verdade, com o horário fixo e as saídas guardadas.
function loggerWriting(level: LogLevel, format: LogFormatName = LOG_FORMAT_NAME.JSON): { logger: Logger; written: WrittenLine[] } {
  const written: WrittenLine[] = [];
  const output = {
    [LOG_STREAM.STANDARD]: (line: string) => written.push({ stream: LOG_STREAM.STANDARD, line }),
    [LOG_STREAM.ERROR]: (line: string) => written.push({ stream: LOG_STREAM.ERROR, line }),
  };
  return { logger: createLogger({ format, level }, { wallClock: () => NOW, output }), written };
}

describe("createLogger", () => {
  it("escreve a linha com o horário, o nível, a mensagem e os campos", () => {
    const { logger, written } = loggerWriting(LOG_LEVEL.INFO);

    logger.info("GET / → 200", { requestId: "abc", status: 200 });

    expect(JSON.parse(written[0]?.line ?? "")).toEqual({ time: NOW.toISOString(), level: "info", msg: "GET / → 200", requestId: "abc", status: 200 });
  });

  it("descarta o que é menos grave que o nível escolhido", () => {
    const { logger, written } = loggerWriting(LOG_LEVEL.WARN);

    logger.debug("conexão");
    logger.info("acesso");
    logger.warn("502");
    logger.error("falha");

    expect(written.map(({ line }) => JSON.parse(line).msg)).toEqual(["502", "falha"]);
  });

  it("no nível debug, escreve tudo", () => {
    const { logger, written } = loggerWriting(LOG_LEVEL.DEBUG);

    logger.debug("conexão");

    expect(written).toHaveLength(1);
  });

  it("escreve na saída que o formato escolhe", () => {
    const { logger, written } = loggerWriting(LOG_LEVEL.INFO, LOG_FORMAT_NAME.TEXT);

    logger.info("acesso");
    logger.error("falha");

    expect(written.map(({ stream }) => stream)).toEqual([LOG_STREAM.STANDARD, LOG_STREAM.ERROR]);
  });
});

describe("withFields", () => {
  it("acrescenta os mesmos campos às linhas de todos os níveis", () => {
    const book = new LogBook();
    const logger = withFields(book, { requestId: "abc" });

    logger.debug("d");
    logger.info("i", { status: 200 });
    logger.warn("w");
    logger.error("e");

    expect(book.lines.map(({ fields }) => fields)).toEqual([{ requestId: "abc" }, { requestId: "abc", status: 200 }, { requestId: "abc" }, { requestId: "abc" }]);
  });
});

describe("describeError", () => {
  it("guarda a mensagem e o stack trace de um Error", () => {
    const error = new Error("quebrou");

    expect(describeError(error)).toEqual({ error: "quebrou", stack: error.stack });
  });

  it("aceita o que não é um Error", () => {
    expect(describeError("texto lançado")).toEqual({ error: "texto lançado" });
  });
});
