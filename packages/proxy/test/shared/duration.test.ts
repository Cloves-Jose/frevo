import { describe, expect, it } from "vitest";
import { parseDuration } from "../../src/shared/duration.js";
import { saying } from "../support/language.js";

describe("parseDuration", () => {
  it.each([
    { text: "500ms", ms: 500 },
    { text: "30s", ms: 30_000 },
    { text: "5m", ms: 300_000 },
  ])("lê $text como $ms ms", ({ text, ms }) => {
    expect(parseDuration(text)).toEqual({ ok: true, value: ms });
  });

  it.each(["30", "0s", "05s", "1.5s", "-1s", "30 s", "1h", "s"])("recusa %j", (text) => {
    expect(parseDuration(text)).toEqual({
      ok: false,
      error: saying(`Duração inválida: "${text}". Use um número com ms, s ou m, como 500ms, 30s ou 5m`),
    });
  });

  it("aceita o maior prazo que um timer do Node suporta", () => {
    expect(parseDuration("35791m")).toEqual({ ok: true, value: 2_147_460_000 });
  });

  it("recusa um prazo acima do que um timer do Node suporta, que viraria um timeout imediato", () => {
    expect(parseDuration("35792m")).toEqual({
      ok: false,
      error: saying('Duração longa demais: "35792m". O máximo é 2147483647 ms, cerca de 24 dias'),
    });
  });
});
