import { describe, expect, it } from "vitest";
import { CRLF, HEAD_TERMINATOR } from "../../src/http/constants.js";
import { parseRequest, type HttpRequest } from "../../src/http/request.js";

const BODY_WITH_ACCENT = "olá!";
// "á" ocupa 2 bytes em UTF-8: são 4 caracteres, mas 5 bytes.
const BODY_WITH_ACCENT_BYTES = 5;

describe("parseRequest", () => {
  describe("com requisição válida", () => {
    it("interpreta método, alvo e versão da request line", () => {
      const request = parseValid(rawRequest(["GET /health HTTP/1.1"]));

      expect(request.method).toBe("GET");
      expect(request.target).toBe("/health");
      expect(request.version).toBe("HTTP/1.1");
    });

    it("normaliza os nomes de cabeçalho para minúsculas", () => {
      const request = parseValid(rawRequest(["GET / HTTP/1.1", "X-Custom-Header: valor"]));

      expect(request.headers.get("x-custom-header")).toBe("valor");
    });

    it("separa nome e valor no primeiro dois-pontos", () => {
      const request = parseValid(rawRequest(["GET / HTTP/1.1", "Host: localhost:8080"]));

      expect(request.headers.get("host")).toBe("localhost:8080");
    });

    it("remove os espaços opcionais ao redor do valor", () => {
      const request = parseValid(rawRequest(["GET / HTTP/1.1", "Accept:   text/plain   "]));

      expect(request.headers.get("accept")).toBe("text/plain");
    });

    it("aceita cabeçalho com valor vazio", () => {
      const request = parseValid(rawRequest(["GET / HTTP/1.1", "X-Empty:"]));

      expect(request.headers.get("x-empty")).toBe("");
    });

    it("junta cabeçalhos repetidos em uma lista separada por vírgula", () => {
      const request = parseValid(rawRequest(["GET / HTTP/1.1", "Accept: text/plain", "accept: text/html"]));

      expect(request.headers.get("accept")).toBe("text/plain, text/html");
    });

    it("devolve corpo vazio quando não há Content-Length", () => {
      const request = parseValid(rawRequest(["GET / HTTP/1.1"]));

      expect(request.body.length).toBe(0);
    });

    it("lê o corpo pelo Content-Length contado em bytes", () => {
      const head = ["POST / HTTP/1.1", `Content-Length: ${BODY_WITH_ACCENT_BYTES}`];
      const request = parseValid(rawRequest(head, BODY_WITH_ACCENT));

      expect(request.body.toString()).toBe(BODY_WITH_ACCENT);
    });

    it("ignora os bytes além do Content-Length", () => {
      const head = ["POST / HTTP/1.1", "Content-Length: 3"];
      const request = parseValid(rawRequest(head, "abcGET / HTTP/1.1"));

      expect(request.body.toString()).toBe("abc");
    });
  });

  describe("com requisição inválida", () => {
    it.each([
      { scenario: "cabeça sem a linha vazia final", raw: Buffer.from("GET / HTTP/1.1" + CRLF), error: "Cabeçalho incompleto" },
      { scenario: "request line vazia", raw: rawRequest([""]), error: "Request line" },
      { scenario: "request line com duas partes", raw: rawRequest(["GET /"]), error: "Request line" },
      { scenario: "request line com quatro partes", raw: rawRequest(["GET / x HTTP/1.1"]), error: "Request line" },
      { scenario: "espaço duplo na request line", raw: rawRequest(["GET  / HTTP/1.1"]), error: "Request line" },
      { scenario: "método com caractere proibido", raw: rawRequest(["GE(T / HTTP/1.1"]), error: "Método inválido" },
      { scenario: "versão sem o prefixo HTTP/", raw: rawRequest(["GET / 1.1"]), error: "Versão HTTP inválida" },
      { scenario: "versão em minúsculas", raw: rawRequest(["GET / http/1.1"]), error: "Versão HTTP inválida" },
      { scenario: "cabeçalho sem dois-pontos", raw: rawRequest(["GET / HTTP/1.1", "Host localhost"]), error: "Cabeçalho sem" },
      { scenario: "espaço antes dos dois-pontos", raw: rawRequest(["GET / HTTP/1.1", "Host : x"]), error: "Nome de cabeçalho inválido" },
      { scenario: "nome de cabeçalho vazio", raw: rawRequest(["GET / HTTP/1.1", ": x"]), error: "Nome de cabeçalho inválido" },
    ])("rejeita $scenario", ({ raw, error }) => {
      expect(parseInvalid(raw)).toContain(error);
    });

    it.each([
      { scenario: "notação científica", contentLength: "1e3" },
      { scenario: "hexadecimal", contentLength: "0x10" },
      { scenario: "número negativo", contentLength: "-5" },
      { scenario: "valor vazio", contentLength: "" },
      { scenario: "lista de valores, como fica um Content-Length repetido", contentLength: "5, 5" },
    ])("rejeita Content-Length em $scenario", ({ contentLength }) => {
      const raw = rawRequest(["POST / HTTP/1.1", `Content-Length: ${contentLength}`]);

      expect(parseInvalid(raw)).toContain("Content-Length inválido");
    });

    it("rejeita corpo menor que o Content-Length", () => {
      const raw = rawRequest(["POST / HTTP/1.1", "Content-Length: 10"], "abc");

      expect(parseInvalid(raw)).toContain("Corpo incompleto");
    });
  });
});

function rawRequest(headLines: string[], body = ""): Buffer {
  return Buffer.from(headLines.join(CRLF) + HEAD_TERMINATOR + body);
}

function parseValid(raw: Buffer): HttpRequest {
  const result = parseRequest(raw);
  if (!result.ok) {
    throw new Error(`Esperava sucesso, mas o parser falhou com: ${result.error}`);
  }
  return result.value;
}

function parseInvalid(raw: Buffer): string {
  const result = parseRequest(raw);
  if (result.ok) {
    throw new Error("Esperava falha, mas o parser aceitou a requisição");
  }
  return result.error;
}
