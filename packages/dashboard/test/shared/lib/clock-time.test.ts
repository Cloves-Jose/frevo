import { describe, expect, it } from "vitest";

import { LOCALE } from "../../../src/shared/i18n";
import { formatClockTime, formatDayAndTime, formatPreciseClockTime } from "../../../src/shared/lib";

const LOCAL_MORNING = new Date(2026, 11, 14, 9, 5, 7, 481).toISOString();

describe("formatClockTime", () => {
  it("mostra o horário local com horas, minutos e segundos, sempre com dois dígitos", () => {
    expect(formatClockTime(LOCAL_MORNING, LOCALE.PT_BR)).toBe("09:05:07");
  });
});

describe("formatPreciseClockTime", () => {
  it("acrescenta os milissegundos, com três dígitos", () => {
    expect(formatPreciseClockTime(LOCAL_MORNING, LOCALE.PT_BR)).toBe("09:05:07,481");
  });
});

describe("formatDayAndTime", () => {
  it("diz Hoje para um instante do mesmo dia", () => {
    expect(formatDayAndTime({ isoTime: LOCAL_MORNING, now: new Date(2026, 11, 14, 23, 59) }, LOCALE.PT_BR)).toBe("Hoje, 09:05:07");
  });

  it("diz o dia quando ele já passou, mesmo há poucas horas", () => {
    expect(formatDayAndTime({ isoTime: LOCAL_MORNING, now: new Date(2026, 11, 15, 0, 1) }, LOCALE.PT_BR)).toBe("14/12, 09:05:07");
  });
});

describe("o horário em cada idioma", () => {
  it.each(Object.values(LOCALE))("vai de 0 a 23 em %s, como nos logs", (locale) => {
    expect(formatClockTime(new Date(2026, 11, 14, 0, 5, 7).toISOString(), locale)).toBe("00:05:07");
    expect(formatClockTime(new Date(2026, 11, 14, 21, 5, 7).toISOString(), locale)).toBe("21:05:07");
  });

  it("escreve o mês por extenso em inglês, em que 12/10 seria ambíguo", () => {
    expect(formatDayAndTime({ isoTime: LOCAL_MORNING, now: new Date(2026, 11, 15) }, LOCALE.EN)).toBe("Dec 14, 09:05:07");
  });
});
