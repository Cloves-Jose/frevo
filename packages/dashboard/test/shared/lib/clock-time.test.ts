import { describe, expect, it } from "vitest";

import { formatClockTime, formatPreciseClockTime } from "../../../src/shared/lib";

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
