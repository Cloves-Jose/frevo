import { describe, expect, it } from "vitest";
import { parseCommandLine } from "../src/cli.js";

describe("parseCommandLine", () => {
  it("sem argumentos, não escolhe backend", () => {
    expect(parseCommandLine([])).toEqual({ ok: true, value: {} });
  });

  it.each([["--target", "localhost:3000"], ["--target=localhost:3000"]])("lê o backend de %s", (...args) => {
    expect(parseCommandLine(args)).toEqual({ ok: true, value: { backend: { host: "localhost", port: 3000 } } });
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

  it("recusa um --target sem endereço", () => {
    expect(parseCommandLine(["--target"])).toMatchObject({ ok: false, error: expect.stringContaining("Falta o endereço do backend") });
  });

  it("repassa a recusa de um endereço inválido", () => {
    expect(parseCommandLine(["--target", "https://localhost:3000"]).ok).toBe(false);
  });
});
