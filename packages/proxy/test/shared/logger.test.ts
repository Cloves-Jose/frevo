import { LOCALE } from "@frevo/events";
import { describe, expect, it } from "vitest";
import { LOG_LEVEL, LOG_STREAM, type LogStream } from "../../src/shared/log-entry.js";
import { LOG_FORMAT_NAME } from "../../src/shared/log-formats.js";
import { LocalizedError, type LocalizedText } from "../../src/shared/localized-text.js";
import { createLogger, describeError, withFields, type Logger, type LogOptions } from "../../src/shared/logger.js";
import { TEST_LOCALE, untranslated } from "../support/language.js";
import { LogBook } from "../support/log-book.js";

const CLOSED: LocalizedText = { "pt-BR": "a conexão caiu", en: "the connection dropped", es: "la conexión cayó" };
const NOW = new Date("2026-12-09T14:03:12.481Z");

interface WrittenLine {
  stream: LogStream;
  line: string;
}

// Um logger de verdade, com o horário fixo e as saídas guardadas.
function loggerWriting(options: Partial<LogOptions>): { logger: Logger; written: WrittenLine[] } {
  const written: WrittenLine[] = [];
  const output = {
    [LOG_STREAM.STANDARD]: (line: string) => written.push({ stream: LOG_STREAM.STANDARD, line }),
    [LOG_STREAM.ERROR]: (line: string) => written.push({ stream: LOG_STREAM.ERROR, line }),
  };
  return { logger: createLogger({ format: LOG_FORMAT_NAME.JSON, level: LOG_LEVEL.INFO, locale: TEST_LOCALE, ...options }, { wallClock: () => NOW, output }), written };
}

describe("createLogger", () => {
  it("escreve a linha com o horário, o nível, a mensagem e os campos", () => {
    const { logger, written } = loggerWriting({ level: LOG_LEVEL.INFO });

    logger.info(untranslated("GET / → 200"), { requestId: "abc", status: 200 });

    expect(JSON.parse(written[0]?.line ?? "")).toEqual({ time: NOW.toISOString(), level: "info", msg: "GET / → 200", requestId: "abc", status: 200 });
  });

  it("descarta o que é menos grave que o nível escolhido", () => {
    const { logger, written } = loggerWriting({ level: LOG_LEVEL.WARN });

    logger.debug(untranslated("conexão"));
    logger.info(untranslated("acesso"));
    logger.warn(untranslated("502"));
    logger.error(untranslated("falha"));

    expect(written.map(({ line }) => JSON.parse(line).msg)).toEqual(["502", "falha"]);
  });

  it("no nível debug, escreve tudo", () => {
    const { logger, written } = loggerWriting({ level: LOG_LEVEL.DEBUG });

    logger.debug(untranslated("conexão"));

    expect(written).toHaveLength(1);
  });

  it("escreve na saída que o formato escolhe", () => {
    const { logger, written } = loggerWriting({ format: LOG_FORMAT_NAME.TEXT });

    logger.info(untranslated("acesso"));
    logger.error(untranslated("falha"));

    expect(written.map(({ stream }) => stream)).toEqual([LOG_STREAM.STANDARD, LOG_STREAM.ERROR]);
  });

  it.each(Object.values(LOCALE))("escreve a mensagem e os campos em %s, com os nomes dos campos iguais", (locale) => {
    const { logger, written } = loggerWriting({ locale });

    logger.info(CLOSED, { reason: CLOSED });

    expect(JSON.parse(written[0]?.line ?? "")).toMatchObject({ level: "info", msg: CLOSED[locale], reason: CLOSED[locale] });
  });
});

describe("withFields", () => {
  it("acrescenta os mesmos campos às linhas de todos os níveis", () => {
    const book = new LogBook();
    const logger = withFields(book, { requestId: "abc" });

    logger.debug(untranslated("d"));
    logger.info(untranslated("i"), { status: 200 });
    logger.warn(untranslated("w"));
    logger.error(untranslated("e"));

    expect(book.lines.map(({ fields }) => fields)).toEqual([{ requestId: "abc" }, { requestId: "abc", status: 200 }, { requestId: "abc" }, { requestId: "abc" }]);
  });
});

describe("describeError", () => {
  it("guarda a mensagem e o stack trace de um Error", () => {
    const error = new Error("quebrou");

    expect(describeError(error)).toEqual({ error: "quebrou", stack: error.stack });
  });

  it("traduz a mensagem de um erro do frevo, também no começo do stack trace", () => {
    const { logger, written } = loggerWriting({ locale: LOCALE.ES });

    logger.error(CLOSED, describeError(new LocalizedError(CLOSED)));

    expect(JSON.parse(written[0]?.line ?? "")).toMatchObject({ error: CLOSED.es, stack: expect.stringMatching(/^Error: la conexión cayó\n +at /) });
  });

  it("aceita o que não é um Error", () => {
    expect(describeError("texto lançado")).toEqual({ error: "texto lançado" });
  });
});
