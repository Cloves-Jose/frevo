import { describe, expect, it } from "vitest";
import { readMeasurement, type Measurement } from "./load.ts";
import { formatTable, median, type Round } from "./report.ts";

describe("median", () => {
  it.each([
    { values: [30, 10, 20], expected: 20 },
    { values: [10, 20, 30, 40], expected: 25 },
    { values: [7], expected: 7 },
    { values: [900, 1_000, 10], expected: 900 },
  ])("de $values é $expected", ({ values, expected }) => {
    expect(median(values)).toBe(expected);
  });

  it("não existe numa lista vazia", () => {
    expect(() => median([])).toThrow("lista vazia");
  });
});

describe("readMeasurement", () => {
  it("lê a taxa, a vazão e a latência em milissegundos", () => {
    expect(readMeasurement(ohaReport())).toEqual({ requestsPerSecond: 950.5, bytesPerSecond: 1_000_000, p50Ms: 2, p99Ms: 10 });
  });

  it("não conta como falha o que o fim do tempo cortou", () => {
    expect(() => readMeasurement(ohaReport({ errorDistribution: { "aborted due to deadline": 50 } }))).not.toThrow();
  });

  it.each([{ statusCodeDistribution: { "200": 10, "502": 1 } }, { errorDistribution: { "connection refused": 3 } }])(
    "recusa uma medição com falhas: %o",
    (overrides) => {
      expect(() => readMeasurement(ohaReport(overrides))).toThrow("Medição com falhas");
    },
  );
});

describe("formatTable", () => {
  it("mostra a mediana das rodadas de cada alvo", () => {
    const rounds = [buildRound(900, 1), buildRound(1_100, 3), buildRound(1_000, 2)];

    expect(formatTable([{ name: "frevo", rounds }]).split("\n").at(-1)).toBe("| frevo | 1.000 | 2,0 ms | 4,0 ms | 300 MB/s | 100 MiB |");
  });

  it("não mostra memória para o backend sem proxy", () => {
    const rounds = [{ ...buildRound(1_000, 1), peakMemoryBytes: 0 }];

    expect(formatTable([{ name: "Sem proxy", rounds }])).toMatch(/\| — \|$/);
  });
});

function ohaReport(overrides: Record<string, unknown> = {}): string {
  return JSON.stringify({
    summary: { requestsPerSec: 950.5, sizePerSec: 1_000_000 },
    latencyPercentiles: { p50: 0.002, p99: 0.01 },
    statusCodeDistribution: { "200": 10 },
    errorDistribution: {},
    ...overrides,
  });
}

function buildRound(requestsPerSecond: number, p50Ms: number): Round {
  const measurement: Measurement = { requestsPerSecond, bytesPerSecond: 300_000_000, p50Ms, p99Ms: p50Ms * 2 };
  return { throughput: measurement, latency: measurement, transfer: measurement, peakMemoryBytes: 100 * 1024 * 1024 };
}
