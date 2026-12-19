import { FALLBACK_LOCALE } from "@frevo/events";
import { describe, expect, it } from "vitest";
import { parseOptions, type OptionTexts } from "../../src/config/options.js";
import { resolveSettings } from "../../src/config/resolve-settings.js";
import type { LocalizedText } from "../../src/shared/localized-text.js";
import { DEFAULT_LOG_OPTIONS } from "../../src/shared/logger.js";
import type { Result } from "../../src/shared/result.js";
import { saying } from "../support/language.js";
import { resolved } from "../support/settings.js";

function resolve(texts: OptionTexts): Result<unknown, LocalizedText> {
  const options = parseOptions(texts, (name) => name);
  return options.ok ? resolveSettings([options.value]) : options;
}

describe("resolveSettings", () => {
  it("sem nenhuma opção, atende as rotas da aplicação com os padrões", () => {
    expect(resolveSettings([])).toEqual({
      ok: true,
      value: { log: DEFAULT_LOG_OPTIONS, ports: { frevo: 8080, dashboard: 8081 }, dashboardHost: "127.0.0.1", maxBodyBytes: 1024 * 1024, locale: FALLBACK_LOCALE },
    });
  });

  it("cada opção vale pela última fonte que a declarou, e as outras continuam", () => {
    const settings = resolved({ targets: ["3000"], timeout: "10s", port: "9000" }, { timeout: "20s" }, { port: "9500" });

    expect(settings).toMatchObject({ proxy: { timeouts: { responseMs: 20_000 } }, ports: { frevo: 9500 } });
  });

  it("os backends de uma fonte substituem os da outra, sem juntar as listas", () => {
    const settings = resolved({ targets: ["3000", "3001"] }, { targets: ["4000"] });

    expect(settings.proxy?.routes[0].backends).toEqual([{ host: "localhost", port: 4000 }]);
  });

  it("o --target substitui todas as rotas do arquivo", () => {
    const settings = resolved({ routes: { "/api": { targets: ["3000"] }, "/auth": { targets: ["3001"] } } }, { targets: ["4000"] });

    expect(settings.proxy?.routes).toEqual([{ prefix: "/", backends: [{ host: "localhost", port: 4000 }], strategy: "round-robin" }]);
  });

  it("a estratégia da rota vale sobre a geral, que fica para as outras", () => {
    const routes = { "/api": { targets: ["3000"], balance: "round-robin" }, "/": { targets: ["3001"] } };

    const settings = resolved({ routes }, { balance: "least-connections" });

    expect(settings.proxy?.routes.map(({ strategy }) => strategy)).toEqual(["round-robin", "least-connections"]);
  });

  it("reaproveita as conexões com o backend, até o arquivo desligar", () => {
    expect(resolved({ targets: ["3000"] }).proxy?.reuseConnections).toBe(true);
    expect(resolved({ targets: ["3000"], reuseConnections: "false" }).proxy?.reuseConnections).toBe(false);
  });

  it("recusa targets e routes na mesma fonte", () => {
    expect(resolve({ targets: ["3000"], routes: { "/api": { targets: ["3001"] } } })).toEqual({ ok: false, error: saying("e não os dois") });
  });

  it.each<[string, OptionTexts]>([
    ["--strip-prefix", { stripPrefix: "/api" }],
    ["--balance", { balance: "least-connections" }],
    ["--rate-limit", { rateLimit: "10/s" }],
    ["--timeout", { timeout: "5m" }],
    ["connectTimeout", { connectTimeout: "1s" }],
    ["reuseConnections", { reuseConnections: "false" }],
    ["--chaos", { chaos: "latency=1s" }],
  ])("recusa o %s sem nenhum backend", (name, texts) => {
    expect(resolve(texts)).toEqual({ ok: false, error: saying(`O ${name} só vale para um backend`) });
  });

  it("abre o painel no endereço escolhido", () => {
    expect(resolved({ dashboardHost: "0.0.0.0" }).dashboardHost).toBe("0.0.0.0");
  });

  it("recusa a mesma porta para o frevo e o painel, mesmo quando uma delas é o padrão", () => {
    expect(resolve({ port: "8081" })).toEqual({ ok: false, error: saying("mesma porta, a 8081") });
  });
});
