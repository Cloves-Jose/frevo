import { describe, expect, it } from "vitest";
import { parseCommandLine, type ProxyOptions } from "../src/cli.js";
import { KEEP_PATH } from "../src/proxy/path-rewrite.js";

describe("parseCommandLine", () => {
  it("sem argumentos, atende as rotas da aplicação", () => {
    expect(parseCommandLine([])).toEqual({ ok: true, value: {} });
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
    { scenario: "um prefixo inválido", args: ["--target", "3000", "--strip-prefix", "api"], message: 'Prefixo inválido: "api"' },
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
