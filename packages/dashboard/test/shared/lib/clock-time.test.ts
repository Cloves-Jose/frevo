import { describe, expect, it } from "vitest";

import { formatClockTime, formatDayAndTime, formatPreciseClockTime } from "../../../src/shared/lib";

const LOCAL_MORNING = new Date(2026, 11, 14, 9, 5, 7, 481).toISOString();

describe("formatClockTime", () => {
  it("mostra o horário local com horas, minutos e segundos, sempre com dois dígitos", () => {
    expect(formatClockTime(LOCAL_MORNING)).toBe("09:05:07");
  });
});

describe("formatPreciseClockTime", () => {
  it("acrescenta os milissegundos, com três dígitos", () => {
    expect(formatPreciseClockTime(LOCAL_MORNING)).toBe("09:05:07,481");
  });
});

describe("formatDayAndTime", () => {
  it("diz Hoje para um instante do mesmo dia", () => {
    expect(formatDayAndTime(LOCAL_MORNING, new Date(2026, 11, 14, 23, 59))).toBe("Hoje, 09:05:07");
  });

  it("diz o dia quando ele já passou, mesmo há poucas horas", () => {
    expect(formatDayAndTime(LOCAL_MORNING, new Date(2026, 11, 15, 0, 1))).toBe("14/12, 09:05:07");
  });
});
