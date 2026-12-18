import { describe, expect, it } from "vitest";
import { parseChaos } from "../../src/chaos/chaos-settings.js";
import { saying } from "../support/language.js";

describe("parseChaos", () => {
  it.each([
    { text: "latency=200ms", latencyMs: 200, jitterMs: 0 },
    { text: "latency=200ms,jitter=50ms", latencyMs: 200, jitterMs: 50 },
    { text: "jitter=50ms, latency=1s", latencyMs: 1_000, jitterMs: 50 },
    { text: "latency=5m,jitter=5m", latencyMs: 300_000, jitterMs: 300_000 },
  ])("lê $text", ({ text, latencyMs, jitterMs }) => {
    expect(parseChaos(text)).toEqual({ ok: true, value: { latency: { latencyMs, jitterMs } } });
  });

  it("lê a chance de cada falha, sem latência", () => {
    expect(parseChaos("error=10%,cut=5%")).toEqual({ ok: true, value: { faults: { error: 10, cut: 5 } } });
  });

  it("aceita falhas que somam 100%", () => {
    expect(parseChaos("error=50%,drop=50%")).toMatchObject({ ok: true });
  });

  it("lê o cenário pronto, com latência e as três falhas", () => {
    expect(parseChaos("unstable-backend")).toEqual({
      ok: true,
      value: { latency: { latencyMs: 300, jitterMs: 200 }, faults: { error: 10, drop: 5, cut: 5 } },
    });
  });

  it.each([
    { scenario: "um cenário desconhecido, citando o que existe", text: "3g", message: "Use um cenário pronto (unstable-backend)" },
    { scenario: "falhas que somam mais de 100%", text: "error=60%,drop=41%", message: "As falhas somam 101%" },
    { scenario: "uma porcentagem sem o sinal", text: "error=10", message: 'Porcentagem inválida: "10"' },
    { scenario: "zero por cento", text: "error=0%", message: 'Porcentagem inválida: "0%"' },
    { scenario: "mais de 100%", text: "error=101%", message: 'Porcentagem inválida: "101%"' },
    { scenario: "uma duração no lugar da porcentagem", text: "drop=10ms", message: 'Porcentagem inválida: "10ms"' },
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
    expect(parseChaos(text)).toMatchObject({ ok: false, error: saying(message) });
  });
});
