import { describe, expect, it } from "vitest";

import { formatClockTime } from "../../../../src/pages/home/lib/clock-time";

describe("formatClockTime", () => {
  it("mostra o horário local com horas, minutos e segundos, sempre com dois dígitos", () => {
    const localMorning = new Date(2026, 11, 14, 9, 5, 7).toISOString();

    expect(formatClockTime(localMorning)).toBe("09:05:07");
  });
});
