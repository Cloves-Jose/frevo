import { describe, expect, it } from "vitest";
import { parseOptions, type OptionTexts } from "../../src/config/options.js";
import { resolveSettings } from "../../src/config/resolve-settings.js";
import { DEFAULT_LOG_OPTIONS } from "../../src/shared/logger.js";
import type { Result } from "../../src/shared/result.js";
import { resolved } from "../support/settings.js";

function resolve(texts: OptionTexts): Result<unknown, string> {
  const options = parseOptions(texts, (name) => name);
  return options.ok ? resolveSettings([options.value]) : options;
}

describe("resolveSettings", () => {
  it("sem nenhuma opção, atende as rotas da aplicação com os padrões", () => {
    expect(resolveSettings([])).toEqual({
      ok: true,
      value: { log: DEFAULT_LOG_OPTIONS, ports: { frevo: 8080, dashboard: 8081 }, maxBodyBytes: 1024 * 1024 },
    });
  });

  it("cada opção vale pela última fonte que a declarou, e as outras continuam", () => {
    const settings = resolved({ targets: ["3000"], timeout: "10s", port: "9000" }, { timeout: "20s" }, { port: "9500" });

    expect(settings).toMatchObject({ proxy: { timeouts: { responseMs: 20_000 } }, ports: { frevo: 9500 } });
  });

  it("os backends de uma fonte substituem os da outra, sem juntar as listas", () => {
    const settings = resolved({ targets: ["3000", "3001"] }, { targets: ["4000"] });

    expect(settings.proxy?.backends).toEqual([{ host: "localhost", port: 4000 }]);
  });

  it.each<[string, OptionTexts]>([
    ["--strip-prefix", { stripPrefix: "/api" }],
    ["--balance", { balance: "least-connections" }],
    ["--rate-limit", { rateLimit: "10/s" }],
    ["--timeout", { timeout: "5m" }],
    ["connectTimeout", { connectTimeout: "1s" }],
    ["--chaos", { chaos: "latency=1s" }],
  ])("recusa o %s sem nenhum backend", (name, texts) => {
    expect(resolve(texts)).toEqual({ ok: false, error: expect.stringContaining(`O ${name} só vale para um backend`) });
  });

  it("recusa a mesma porta para o frevo e o painel, mesmo quando uma delas é o padrão", () => {
    expect(resolve({ port: "8081" })).toEqual({ ok: false, error: expect.stringContaining("mesma porta, a 8081") });
  });
});
