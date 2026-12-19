import { describe, expect, it } from "vitest";
import { decodePathSegments, parseTarget, splitPathSegments, type RequestTarget } from "../../src/http/target.js";
import { TEST_LOCALE } from "../support/language.js";

describe("parseTarget", () => {
  describe("com alvo na forma de origem", () => {
    it.each([
      { target: "/", path: "/" },
      { target: "/greet/Ana?lang=en", path: "/greet/Ana" },
    ])("separa o caminho de $target", ({ target, path }) => {
      expect(parseValid(target).path).toBe(path);
    });

    it("guarda o caminho como chegou, sem decodificar", () => {
      expect(parseValid("/caf%e9/%zz?x=1").path).toBe("/caf%e9/%zz");
    });
  });

  describe("com query", () => {
    it("separa a query do caminho", () => {
      const target = parseValid("/greet/Ana?lang=en&x=1");

      expect(target.path).toBe("/greet/Ana");
      expect([...target.query]).toEqual([
        ["lang", "en"],
        ["x", "1"],
      ]);
    });

    it("decodifica + como espaço e a codificação percentual na query", () => {
      expect(parseValid("/busca?q=frevo+de+rua%21").query.get("q")).toBe("frevo de rua!");
    });

    it("corta só no primeiro ?, pois ? é permitido dentro da query", () => {
      const target = parseValid("/a?b?c");

      expect(target.path).toBe("/a");
      expect(target.query.has("b?c")).toBe(true);
    });

    it("devolve query vazia quando não há ?", () => {
      expect(parseValid("/health").query.size).toBe(0);
    });
  });

  describe("com alvo inválido", () => {
    it.each([
      { scenario: "forma absoluta, usada com proxies", target: "http://exemplo.com/health" },
      { scenario: "forma asterisco, usada com OPTIONS", target: "*" },
      { scenario: "forma authority, usada com CONNECT", target: "exemplo.com:443" },
    ])("recusa a $scenario", ({ target }) => {
      expect(parseInvalid(target)).toContain("forma de origem");
    });
  });
});

describe("decodePathSegments", () => {
  it.each([
    { path: "/", segments: [""] },
    { path: "/health", segments: ["health"] },
    { path: "/health/", segments: ["health", ""] },
    { path: "/greet/Ana", segments: ["greet", "Ana"] },
  ])("divide $path em $segments", ({ path, segments }) => {
    expect(decodeValid(path)).toEqual(segments);
  });

  it("decodifica a codificação percentual de cada segmento", () => {
    // "é" ocupa 2 bytes em UTF-8 (C3 A9), e cada byte vira um %XX.
    expect(decodeValid("/greet/Jos%C3%A9")).toEqual(["greet", "José"]);
  });

  it("mantém %2F dentro do segmento em vez de criar um nível novo no caminho", () => {
    expect(decodeValid("/files/a%2Fb/c")).toEqual(["files", "a/b", "c"]);
  });

  it("mantém + como + no caminho", () => {
    expect(decodeValid("/a+b")).toEqual(["a+b"]);
  });

  it.each([
    { scenario: "dígitos que não são hexadecimais", target: "/%zz" },
    { scenario: "% sem os dois dígitos", target: "/abc%" },
    { scenario: "bytes que não formam UTF-8 válido", target: "/%E0%A4" },
  ])("recusa codificação percentual com $scenario", ({ target }) => {
    expect(decodeInvalid(target)).toContain("Codificação percentual inválida");
  });
});

describe("splitPathSegments", () => {
  it("divide sem decodificar, para os padrões das rotas", () => {
    expect(splitPathSegments("/greet/:name")).toEqual(["greet", ":name"]);
  });
});

function parseValid(target: string): RequestTarget {
  const result = parseTarget(target);
  if (!result.ok) {
    throw new Error(`Esperava alvo válido, mas falhou com: ${result.error[TEST_LOCALE]}`);
  }
  return result.value;
}

function parseInvalid(target: string): string {
  const result = parseTarget(target);
  if (result.ok) {
    throw new Error(`Esperava alvo inválido, mas ${target} foi aceito`);
  }
  return result.error[TEST_LOCALE];
}

function decodeValid(path: string): string[] {
  const result = decodePathSegments(path);
  return result.ok ? result.value : [];
}

function decodeInvalid(path: string): string {
  const result = decodePathSegments(path);
  return result.ok ? "" : result.error[TEST_LOCALE];
}
