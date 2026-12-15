import { beforeAll, describe, expect, it } from "vitest";
import { parseCommandLine, type ProxyOptions } from "../src/cli.js";
import type { ConnectionInfo } from "../src/http/handler.js";
import { NO_CHAOS } from "../src/chaos/chaos-settings.js";
import { KEEP_PATH } from "../src/proxy/path-rewrite.js";
import { UNLIMITED } from "../src/proxy/rate-limiter.js";
import { DEFAULT_LOG_OPTIONS, type LogOptions } from "../src/shared/logger.js";
import { buildRequest } from "./support/http-request.js";
import { LogBook } from "./support/log-book.js";
import { silenceServerLogs } from "./support/tcp-server.js";
import { expectingHttpResponses } from "./support/handler-response.js";

const CLIENT: ConnectionInfo = { remoteAddress: "192.0.2.10" };

beforeAll(() => {
  silenceServerLogs();
});

describe("parseCommandLine", () => {
  it("sem argumentos, atende as rotas da aplicação", () => {
    expect(parseCommandLine([])).toEqual({ ok: true, value: { log: DEFAULT_LOG_OPTIONS } });
  });

  it("sem opções de log, escreve em texto no nível info", () => {
    expect(logOptionsOf([])).toEqual({ format: "text", level: "info" });
  });

  it.each([
    { mode: "nas rotas da aplicação", args: ["--log-format", "json", "--log-level", "debug"] },
    { mode: "no proxy", args: ["--target", "3000", "--log-format", "json", "--log-level", "debug"] },
  ])("lê o formato e o nível do log $mode", ({ args }) => {
    expect(logOptionsOf(args)).toEqual({ format: "json", level: "debug" });
  });

  it.each([["--target", "localhost:3000"], ["--target=localhost:3000"]])("lê o backend de %s", (...args) => {
    expect(proxyOptionsOf(args).backends).toEqual([{ host: "localhost", port: 3000 }]);
  });

  it("lê um backend de cada --target repetido, na ordem", () => {
    expect(proxyOptionsOf(["--target", "3000", "--target", "localhost:3001"]).backends).toEqual([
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
    expect(proxyOptionsOf(["--target", "3000"]).strategy).toBe("round-robin");
  });

  it("lê a estratégia de balanceamento do --balance", () => {
    expect(proxyOptionsOf(["--target", "3000", "--balance", "least-connections"]).strategy).toBe("least-connections");
  });

  it("sem --rate-limit, não limita as requisições", () => {
    expect(proxyOptionsOf(["--target", "3000"]).limitRate).toBe(UNLIMITED);
  });

  it("com --rate-limit, recusa a requisição além do limite com 429", async () => {
    const handle = expectingHttpResponses(proxyOptionsOf(["--target", "3000", "--rate-limit", "1/m"]).limitRate(async () => ({ status: 200, body: "ok" }), new LogBook()));
    await handle(buildRequest(), CLIENT);

    expect((await handle(buildRequest(), CLIENT)).status).toBe(429);
  });

  it("sem --timeout, espera a resposta do backend por 30 s", () => {
    expect(proxyOptionsOf(["--target", "3000"]).responseTimeoutMs).toBe(30_000);
  });

  it("lê do --timeout o prazo de resposta", () => {
    expect(proxyOptionsOf(["--target", "3000", "--timeout", "5m"]).responseTimeoutMs).toBe(300_000);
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
      error: 'Argumento inesperado: "localhost:3000". Para encaminhar a um backend, use --target localhost:3000',
    });
  });

  it.each([["--porta", "3000"], ["-t", "3000"]])("recusa a opção desconhecida %s com a forma de uso", (...args) => {
    expect(parseCommandLine(args)).toMatchObject({ ok: false, error: expect.stringMatching(/^Opção desconhecida: ".+"\. Uso: frevo/) });
  });

  it.each([
    { scenario: "um --target sem endereço", args: ["--target"], message: "Falta o valor depois de --target" },
    { scenario: "um segundo --target sem endereço", args: ["--target", "3000", "--target"], message: "Falta o valor depois de --target" },
    { scenario: "um --strip-prefix sem prefixo", args: ["--target", "3000", "--strip-prefix"], message: "Falta o valor depois de --strip-prefix" },
    { scenario: "um --strip-prefix sem --target", args: ["--strip-prefix", "/api"], message: "só vale para um backend" },
    { scenario: "um --balance sem estratégia", args: ["--target", "3000", "--balance"], message: "Falta o valor depois de --balance" },
    { scenario: "um --balance sem --target", args: ["--balance", "least-connections"], message: "O --balance só vale para um backend" },
    { scenario: "uma estratégia desconhecida", args: ["--target", "3000", "--balance", "random"], message: 'desconhecida: "random"' },
    { scenario: "um --rate-limit sem limite", args: ["--target", "3000", "--rate-limit"], message: "Falta o valor depois de --rate-limit" },
    { scenario: "um --rate-limit sem --target", args: ["--rate-limit", "10/s"], message: "O --rate-limit só vale para um backend" },
    { scenario: "um limite inválido", args: ["--target", "3000", "--rate-limit", "10"], message: 'Limite inválido: "10"' },
    { scenario: "um --timeout sem duração", args: ["--target", "3000", "--timeout"], message: "Falta o valor depois de --timeout" },
    { scenario: "um --timeout sem --target", args: ["--timeout", "5m"], message: "O --timeout só vale para um backend" },
    { scenario: "uma duração inválida", args: ["--target", "3000", "--timeout", "5"], message: 'Duração inválida: "5"' },
    { scenario: "um --chaos sem parâmetros", args: ["--target", "3000", "--chaos"], message: "Falta o valor depois de --chaos" },
    { scenario: "um --chaos sem --target", args: ["--chaos", "latency=1s"], message: "O --chaos só vale para um backend" },
    { scenario: "um prefixo inválido", args: ["--target", "3000", "--strip-prefix", "api"], message: 'Prefixo inválido: "api"' },
    { scenario: "um --log-format sem formato", args: ["--log-format"], message: "Falta o valor depois de --log-format" },
    { scenario: "um formato de log desconhecido", args: ["--log-format", "xml"], message: 'Formato de log desconhecido: "xml"' },
    { scenario: "um --log-level sem nível", args: ["--log-level"], message: "Falta o valor depois de --log-level" },
    { scenario: "um nível de log desconhecido", args: ["--target", "3000", "--log-level", "trace"], message: 'Nível de log desconhecido: "trace"' },
  ])("recusa $scenario", ({ args, message }) => {
    expect(parseCommandLine(args)).toMatchObject({ ok: false, error: expect.stringContaining(message) });
  });

  it.each([
    { scenario: "o único backend", args: ["--target", "https://localhost:3000"] },
    { scenario: "um dos backends", args: ["--target", "3000", "--target", "https://localhost:3000"] },
  ])("repassa a recusa do endereço inválido de $scenario", ({ args }) => {
    expect(parseCommandLine(args)).toMatchObject({ ok: false, error: expect.stringContaining('"https://localhost:3000"') });
  });
});

function proxyOptionsOf(args: string[]): ProxyOptions {
  const commandLine = parseCommandLine(args);
  if (!commandLine.ok || commandLine.value.proxy === undefined) {
    throw new Error(`Esperava as opções do proxy para ${args.join(" ")}`);
  }
  return commandLine.value.proxy;
}

function logOptionsOf(args: string[]): LogOptions {
  const commandLine = parseCommandLine(args);
  if (!commandLine.ok) {
    throw new Error(`Esperava as opções de log para ${args.join(" ")}`);
  }
  return commandLine.value.log;
}
