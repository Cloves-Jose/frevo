import { LOCALE } from "@frevo/events";
import { beforeAll, describe, expect, it } from "vitest";
import { findRequestedLocale, parseCommandLine } from "../src/cli.js";
import type { ConnectionInfo } from "../src/http/handler.js";
import { NO_CHAOS } from "../src/chaos/chaos-settings.js";
import { KEEP_PATH } from "../src/proxy/path-rewrite.js";
import { UNLIMITED } from "../src/proxy/rate-limiter.js";
import { buildRequest } from "./support/http-request.js";
import { LogBook } from "./support/log-book.js";
import { logOptionsOf, proxyOptionsOf, settingsOf } from "./support/settings.js";
import { silenceServerLogs } from "./support/tcp-server.js";
import { expectingHttpResponses } from "./support/handler-response.js";
import { explainingTo, saying, TEST_LOCALE } from "./support/language.js";

const CLIENT: ConnectionInfo = { remoteAddress: "192.0.2.10" };

beforeAll(() => {
  silenceServerLogs();
});

describe("parseCommandLine", () => {
  it("sem argumentos, não escolhe nada", () => {
    expect(parseCommandLine([])).toEqual({ ok: true, value: { options: {}, config: {} } });
  });

  it("lê as portas do frevo e do painel", () => {
    expect(settingsOf(["--port", "9000", "--dashboard-port", "9001"]).ports).toEqual({ frevo: 9000, dashboard: 9001 });
  });

  it("lê o arquivo de configuração e o perfil", () => {
    expect(parseCommandLine(["--config", "outro.ts", "--profile", "instavel"])).toMatchObject({
      value: { config: { configPath: "outro.ts", profile: "instavel" } },
    });
  });

  it("numa opção repetida, vale a última", () => {
    expect(settingsOf(["--port", "9000", "--port", "9002"]).ports.frevo).toBe(9002);
  });

  it("sem opções de log, escreve em texto no nível info", () => {
    expect(logOptionsOf([])).toEqual({ format: "text", level: "info", locale: TEST_LOCALE });
  });

  it.each([
    { mode: "nas rotas da aplicação", args: ["--log-format", "json", "--log-level", "debug"] },
    { mode: "no proxy", args: ["--target", "3000", "--log-format", "json", "--log-level", "debug"] },
  ])("lê o formato e o nível do log $mode", ({ args }) => {
    expect(logOptionsOf(args)).toEqual({ format: "json", level: "debug", locale: TEST_LOCALE });
  });

  it.each([["--target", "localhost:3000"], ["--target=localhost:3000"]])("lê o backend de %s", (...args) => {
    expect(proxyOptionsOf(args).routes[0].backends).toEqual([{ host: "localhost", port: 3000 }]);
  });

  it("lê um backend de cada --target repetido, na ordem", () => {
    expect(proxyOptionsOf(["--target", "3000", "--target", "localhost:3001"]).routes[0].backends).toEqual([
      { host: "localhost", port: 3000 },
      { host: "localhost", port: 3001 },
    ]);
  });

  it("sem --strip-prefix, mantém o caminho", () => {
    expect(proxyOptionsOf(["--target", "localhost:3000"]).rewritePath).toBe(KEEP_PATH);
  });

  it("com --strip-prefix, remove o prefixo do caminho", () => {
    const { rewritePath } = proxyOptionsOf(["--target", "localhost:3000", "--strip-prefix", "/api"]);

    expect(rewritePath({ method: "GET", target: "/api/users", headers: new Map(), body: Buffer.alloc(0) }).target).toBe("/users");
  });

  it("sem --balance, distribui em rodízio", () => {
    expect(proxyOptionsOf(["--target", "3000"]).routes[0].strategy).toBe("round-robin");
  });

  it("lê a estratégia de balanceamento do --balance", () => {
    expect(proxyOptionsOf(["--target", "3000", "--balance", "least-connections"]).routes[0].strategy).toBe("least-connections");
  });

  it("sem --rate-limit, não limita as requisições", () => {
    expect(proxyOptionsOf(["--target", "3000"]).limitRate).toBe(UNLIMITED);
  });

  it("com --rate-limit, recusa a requisição além do limite com 429", async () => {
    const handle = expectingHttpResponses(proxyOptionsOf(["--target", "3000", "--rate-limit", "1/m"]).limitRate(async () => ({ status: 200, body: "ok" }), explainingTo(new LogBook())));
    await handle(buildRequest(), CLIENT);

    expect((await handle(buildRequest(), CLIENT)).status).toBe(429);
  });

  it("sem --timeout, espera a resposta do backend por 30 s", () => {
    expect(proxyOptionsOf(["--target", "3000"]).timeouts.responseMs).toBe(30_000);
  });

  it("lê do --timeout o prazo de resposta", () => {
    expect(proxyOptionsOf(["--target", "3000", "--timeout", "5m"]).timeouts.responseMs).toBe(300_000);
  });

  it("sem --chaos, não provoca nada", () => {
    expect(proxyOptionsOf(["--target", "3000"]).chaos).toBe(NO_CHAOS);
  });

  it("lê do --chaos a latência e o jitter", () => {
    expect(proxyOptionsOf(["--target", "3000", "--chaos", "latency=200ms,jitter=50ms"]).chaos).toEqual({ latency: { latencyMs: 200, jitterMs: 50 } });
  });

  it("sugere o --target quando o endereço vem sem ele", () => {
    expect(parseCommandLine(["localhost:3000"])).toEqual({
      ok: false,
      error: saying('Argumento inesperado: "localhost:3000". Para encaminhar a um backend, use --target localhost:3000'),
    });
  });

  it.each([["--porta", "3000"], ["-t", "3000"]])("recusa a opção desconhecida %s com a forma de uso", (...args) => {
    expect(parseCommandLine(args)).toMatchObject({ ok: false, error: saying(`Opção desconhecida: "${args[0]}". Uso: frevo`) });
  });

  it.each([
    { scenario: "um --target sem endereço", args: ["--target"], message: "Falta o valor depois de --target" },
    { scenario: "um segundo --target sem endereço", args: ["--target", "3000", "--target"], message: "Falta o valor depois de --target" },
    { scenario: "um --strip-prefix sem prefixo", args: ["--target", "3000", "--strip-prefix"], message: "Falta o valor depois de --strip-prefix" },
    { scenario: "um --balance sem estratégia", args: ["--target", "3000", "--balance"], message: "Falta o valor depois de --balance" },
    { scenario: "uma estratégia desconhecida", args: ["--target", "3000", "--balance", "random"], message: 'desconhecida: "random"' },
    { scenario: "um --rate-limit sem limite", args: ["--target", "3000", "--rate-limit"], message: "Falta o valor depois de --rate-limit" },
    { scenario: "um limite inválido", args: ["--target", "3000", "--rate-limit", "10"], message: 'Limite inválido: "10"' },
    { scenario: "um --timeout sem duração", args: ["--target", "3000", "--timeout"], message: "Falta o valor depois de --timeout" },
    { scenario: "uma duração inválida", args: ["--target", "3000", "--timeout", "5"], message: 'Duração inválida: "5"' },
    { scenario: "um --chaos sem parâmetros", args: ["--target", "3000", "--chaos"], message: "Falta o valor depois de --chaos" },
    { scenario: "uma porta inválida", args: ["--port", "70000"], message: '--port: Porta inválida: "70000"' },
    { scenario: "um --profile sem nome", args: ["--profile"], message: "Falta o valor depois de --profile" },
    { scenario: "um prefixo inválido", args: ["--target", "3000", "--strip-prefix", "api"], message: 'Prefixo inválido: "api"' },
    { scenario: "um --log-format sem formato", args: ["--log-format"], message: "Falta o valor depois de --log-format" },
    { scenario: "um formato de log desconhecido", args: ["--log-format", "xml"], message: 'Formato de log desconhecido: "xml"' },
    { scenario: "um --log-level sem nível", args: ["--log-level"], message: "Falta o valor depois de --log-level" },
    { scenario: "um nível de log desconhecido", args: ["--target", "3000", "--log-level", "trace"], message: 'Nível de log desconhecido: "trace"' },
  ])("recusa $scenario", ({ args, message }) => {
    expect(parseCommandLine(args)).toMatchObject({ ok: false, error: saying(message) });
  });

  it.each([
    { scenario: "o único backend", args: ["--target", "https://localhost:3000"] },
    { scenario: "um dos backends", args: ["--target", "3000", "--target", "https://localhost:3000"] },
  ])("repassa a recusa do endereço inválido de $scenario", ({ args }) => {
    expect(parseCommandLine(args)).toMatchObject({ ok: false, error: saying('"https://localhost:3000"') });
  });
});

describe("findRequestedLocale", () => {
  it("acha o idioma mesmo com um erro no resto da linha", () => {
    expect(findRequestedLocale(["--tagret", "3000", "solto", "--lang", "es"])).toBe(LOCALE.ES);
  });

  it.each([
    { scenario: "sem --lang", args: ["--target", "3000"] },
    { scenario: "com um --lang sem valor", args: ["--lang"] },
    { scenario: "com um idioma desconhecido", args: ["--lang", "fr"] },
  ])("não acha nenhum $scenario", ({ args }) => {
    expect(findRequestedLocale(args)).toBeUndefined();
  });
});
