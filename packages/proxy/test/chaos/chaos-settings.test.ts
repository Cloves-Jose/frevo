import { describe, expect, it } from "vitest";
import { parseChaos } from "../../src/chaos/chaos-settings.js";

describe("parseChaos", () => {
  it.each([
    { text: "latency=200ms", latencyMs: 200, jitterMs: 0 },
    { text: "latency=200ms,jitter=50ms", latencyMs: 200, jitterMs: 50 },
    { text: "jitter=50ms, latency=1s", latencyMs: 1_000, jitterMs: 50 },
    { text: "latency=5m,jitter=5m", latencyMs: 300_000, jitterMs: 300_000 },
  ])("lê $text", ({ text, latencyMs, jitterMs }) => {
    expect(parseChaos(text)).toEqual({ ok: true, value: { latency: { latencyMs, jitterMs } } });
  });

  it.each([
    { scenario: "um texto vazio", text: "", message: 'Parâmetro de chaos inválido: ""' },
    { scenario: "um parâmetro sem valor", text: "latency", message: 'Parâmetro de chaos inválido: "latency"' },
    { scenario: "um parâmetro desconhecido", text: "loss=2", message: 'Parâmetro de chaos inválido: "loss=2"' },
    { scenario: "uma vírgula sobrando", text: "latency=1s,", message: "Parâmetro de chaos inválido" },
    { scenario: "uma duração inválida", text: "latency=200", message: 'Duração inválida: "200"' },
    { scenario: "um parâmetro repetido", text: "latency=1s,latency=2s", message: "repetido" },
    { scenario: "um jitter maior que a latência", text: "latency=10ms,jitter=11ms", message: "não pode ser maior que a latência" },
    { scenario: "um jitter sem latência", text: "jitter=50ms", message: "não pode ser maior que a latência" },
    { scenario: "uma latência acima do máximo", text: "latency=301s", message: "o máximo é 5m" },
  ])("recusa $scenario", ({ text, message }) => {
    expect(parseChaos(text)).toMatchObject({ ok: false, error: expect.stringContaining(message) });
  });
});
