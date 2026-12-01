import { describe, expect, it } from "vitest";
import { CRLF, HEAD_TERMINATOR } from "../../src/http/constants.js";
import {
  PARSE_STATUS,
  parseRequest,
  type HttpRequest,
  type ParseResult,
  type ProtocolError,
} from "../../src/http/request.js";
import { STATUS_CODE } from "../../src/http/status.js";

type CompleteResult = Extract<ParseResult, { kind: typeof PARSE_STATUS.COMPLETE }>;

const BODY_WITH_ACCENT = "olá!";
// "á" ocupa 2 bytes em UTF-8: são 4 caracteres, mas 5 bytes.
const BODY_WITH_ACCENT_BYTES = 5;
// Os mesmos limites de src/http/request.ts: os testes fixam o comportamento na fronteira exata.
const MAX_HEAD_BYTES = 16 * 1024;
const MAX_BODY_BYTES = 1024 * 1024;
// Obrigatório no HTTP/1.1 (RFC 9112 §3.2): sem ele, toda requisição 1.1 completa seria recusada com 400.
const HOST = "Host: localhost";
const PADDED_HEAD_PREFIX = "GET / HTTP/1.1" + CRLF + HOST + CRLF + "X-Padding: ";
const PADDING_CHARACTER = "a";
const ONE_BYTE = 1;

describe("parseRequest", () => {
  describe("com requisição completa", () => {
    it("interpreta método, alvo e versão da request line", () => {
      const request = parseValid(rawRequest(["GET /health HTTP/1.1", HOST]));

      expect(request.method).toBe("GET");
      expect(request.target).toBe("/health");
      expect(request.version).toBe("HTTP/1.1");
    });

    it("normaliza os nomes de cabeçalho para minúsculas", () => {
      const request = parseValid(rawRequest(["GET / HTTP/1.1", HOST, "X-Custom-Header: valor"]));

      expect(request.headers.get("x-custom-header")).toBe("valor");
    });

    it("separa nome e valor no primeiro dois-pontos", () => {
      const request = parseValid(rawRequest(["GET / HTTP/1.1", "Host: localhost:8080"]));

      expect(request.headers.get("host")).toBe("localhost:8080");
    });

    it("remove os espaços opcionais ao redor do valor", () => {
      const request = parseValid(rawRequest(["GET / HTTP/1.1", HOST, "Accept:   text/plain   "]));

      expect(request.headers.get("accept")).toBe("text/plain");
    });

    it("aceita cabeçalho com valor vazio", () => {
      const request = parseValid(rawRequest(["GET / HTTP/1.1", HOST, "X-Empty:"]));

      expect(request.headers.get("x-empty")).toBe("");
    });

    it("junta cabeçalhos repetidos em uma lista separada por vírgula", () => {
      const request = parseValid(rawRequest(["GET / HTTP/1.1", HOST, "Accept: text/plain", "accept: text/html"]));

      expect(request.headers.get("accept")).toBe("text/plain, text/html");
    });

    it("devolve corpo vazio quando não há Content-Length", () => {
      const request = parseValid(rawRequest(["GET / HTTP/1.1", HOST]));

      expect(request.body.length).toBe(0);
    });

    it("lê o corpo pelo Content-Length contado em bytes", () => {
      const head = ["POST / HTTP/1.1", HOST, `Content-Length: ${BODY_WITH_ACCENT_BYTES}`];
      const request = parseValid(rawRequest(head, BODY_WITH_ACCENT));

      expect(request.body.toString()).toBe(BODY_WITH_ACCENT);
    });
  });

  describe("com alvo da requisição", () => {
    it("entrega os segmentos do caminho decodificados e a query", () => {
      const request = parseValid(rawRequest(["GET /greet/Jos%C3%A9?lang=en HTTP/1.1", HOST]));

      expect(request.target).toBe("/greet/Jos%C3%A9?lang=en");
      expect(request.pathSegments).toEqual(["greet", "José"]);
      expect(request.query.get("lang")).toBe("en");
    });

    it.each([
      { scenario: "alvo fora da forma de origem", target: "http://exemplo.com/", message: "forma de origem" },
      { scenario: "codificação percentual inválida", target: "/%zz", message: "Codificação percentual inválida" },
    ])("responde 400 para $scenario", ({ target, message }) => {
      const error = parseInvalid(rawRequest([`GET ${target} HTTP/1.1`, HOST]));

      expect(error.status).toBe(STATUS_CODE.BAD_REQUEST);
      expect(error.message).toContain(message);
    });
  });

  describe("com bytes de mais de uma requisição no buffer", () => {
    it("consome exatamente os bytes da requisição quando não há sobra", () => {
      const raw = rawRequest(["POST / HTTP/1.1", HOST, "Content-Length: 3"], "abc");

      expect(parseComplete(raw).consumedBytes).toBe(raw.length);
    });

    it("deixa a requisição seguinte fora do corpo e dos bytes consumidos", () => {
      const first = rawRequest(["POST / HTTP/1.1", HOST, "Content-Length: 3"], "abc");
      const second = rawRequest(["GET /health HTTP/1.1"]);
      const result = parseComplete(Buffer.concat([first, second]));

      expect(result.request.body.toString()).toBe("abc");
      expect(result.consumedBytes).toBe(first.length);
    });
  });

  describe("com requisição incompleta", () => {
    it.each([
      { scenario: "buffer vazio", raw: Buffer.alloc(0) },
      { scenario: "cabeça sem a linha vazia final", raw: Buffer.from("GET / HTTP/1.1" + CRLF + "Host: x" + CRLF) },
      { scenario: "request line pela metade", raw: Buffer.from("GET /hea") },
      { scenario: "corpo menor que o Content-Length", raw: rawRequest(["POST / HTTP/1.1", HOST, "Content-Length: 10"], "abc") },
      { scenario: "corpo ainda não iniciado", raw: rawRequest(["POST / HTTP/1.1", HOST, "Content-Length: 10"]) },
    ])("aguarda mais bytes com $scenario", ({ raw }) => {
      expect(parseRequest(raw).kind).toBe(PARSE_STATUS.INCOMPLETE);
    });
  });

  describe("com requisição malformada", () => {
    it.each([
      { scenario: "request line vazia", raw: rawRequest([""]), message: "Request line" },
      { scenario: "request line com duas partes", raw: rawRequest(["GET /"]), message: "Request line" },
      { scenario: "request line com quatro partes", raw: rawRequest(["GET / x HTTP/1.1"]), message: "Request line" },
      { scenario: "espaço duplo na request line", raw: rawRequest(["GET  / HTTP/1.1"]), message: "Request line" },
      { scenario: "método com caractere proibido", raw: rawRequest(["GE(T / HTTP/1.1"]), message: "Método inválido" },
      { scenario: "versão sem o prefixo HTTP/", raw: rawRequest(["GET / 1.1"]), message: "Versão HTTP inválida" },
      { scenario: "versão em minúsculas", raw: rawRequest(["GET / http/1.1"]), message: "Versão HTTP inválida" },
      { scenario: "versão com dois dígitos", raw: rawRequest(["GET / HTTP/11.0"]), message: "Versão HTTP inválida" },
      { scenario: "cabeçalho sem dois-pontos", raw: rawRequest(["GET / HTTP/1.1", "Host localhost"]), message: "Cabeçalho sem" },
      {
        scenario: "espaço antes dos dois-pontos",
        raw: rawRequest(["GET / HTTP/1.1", "Host : x"]),
        message: "Nome de cabeçalho inválido",
      },
      { scenario: "nome de cabeçalho vazio", raw: rawRequest(["GET / HTTP/1.1", ": x"]), message: "Nome de cabeçalho inválido" },
    ])("responde 400 para $scenario", ({ raw, message }) => {
      const error = parseInvalid(raw);

      expect(error.status).toBe(STATUS_CODE.BAD_REQUEST);
      expect(error.message).toContain(message);
    });

    it.each([
      { scenario: "notação científica", contentLength: "1e3" },
      { scenario: "hexadecimal", contentLength: "0x10" },
      { scenario: "número negativo", contentLength: "-5" },
      { scenario: "valor vazio", contentLength: "" },
      { scenario: "lista de valores, como fica um Content-Length repetido", contentLength: "5, 5" },
    ])("responde 400 para Content-Length em $scenario", ({ contentLength }) => {
      const error = parseInvalid(rawRequest(["POST / HTTP/1.1", HOST, `Content-Length: ${contentLength}`]));

      expect(error.status).toBe(STATUS_CODE.BAD_REQUEST);
      expect(error.message).toContain("Content-Length inválido");
    });

    it("rejeita a cabeça inválida sem esperar pelo corpo", () => {
      const raw = rawRequest(["GET / HTTP/1.1", "Host : x", "Content-Length: 10"]);

      expect(parseRequest(raw).kind).toBe(PARSE_STATUS.INVALID);
    });
  });

  describe("com versão HTTP", () => {
    it.each(["HTTP/1.0", "HTTP/1.1", "HTTP/1.9"])("aceita %s, pois a versão menor não muda a sintaxe", (version) => {
      expect(parseValid(rawRequest([`GET / ${version}`, HOST])).version).toBe(version);
    });

    it.each(["HTTP/2.0", "HTTP/0.9", "HTTP/3.0"])("responde 505 para %s", (version) => {
      const error = parseInvalid(rawRequest([`GET / ${version}`]));

      expect(error.status).toBe(STATUS_CODE.HTTP_VERSION_NOT_SUPPORTED);
      expect(error.message).toContain(version);
    });
  });

  describe("com método", () => {
    it.each(["GET", "HEAD", "POST"])("aceita %s", (method) => {
      expect(parseValid(rawRequest([`${method} / HTTP/1.1`, HOST])).method).toBe(method);
    });

    it.each([
      { scenario: "método que o servidor não implementa", method: "DELETE" },
      { scenario: "método desconhecido", method: "BREW" },
      { scenario: "método em minúsculas, pois o método diferencia maiúsculas", method: "get" },
    ])("responde 501 para $scenario", ({ method }) => {
      const error = parseInvalid(rawRequest([`${method} / HTTP/1.1`]));

      expect(error.status).toBe(STATUS_CODE.NOT_IMPLEMENTED);
      expect(error.message).toContain(method);
    });
  });

  describe("com cabeçalho Host", () => {
    it.each(["HTTP/1.1", "HTTP/1.9"])("responde 400 para %s sem Host", (version) => {
      const error = parseInvalid(rawRequest([`GET / ${version}`]));

      expect(error.status).toBe(STATUS_CODE.BAD_REQUEST);
      expect(error.message).toContain("Host ausente");
    });

    it("aceita HTTP/1.0 sem Host, pois o cabeçalho só passou a ser obrigatório no HTTP/1.1", () => {
      expect(parseRequest(rawRequest(["GET / HTTP/1.0"])).kind).toBe(PARSE_STATUS.COMPLETE);
    });

    it("aceita Host vazio, previsto para alvos sem authority", () => {
      expect(parseValid(rawRequest(["GET / HTTP/1.1", "Host:"])).headers.get("host")).toBe("");
    });

    it.each([
      { scenario: "com o mesmo valor", hostLines: ["Host: a", "Host: a"] },
      { scenario: "com valores diferentes", hostLines: ["Host: a", "host: b"] },
    ])("responde 400 para Host repetido $scenario", ({ hostLines }) => {
      const error = parseInvalid(rawRequest(["GET / HTTP/1.1", ...hostLines]));

      expect(error.status).toBe(STATUS_CODE.BAD_REQUEST);
      expect(error.message).toContain("Host repetido");
    });

    it("recusa Host repetido também em HTTP/1.0", () => {
      expect(parseInvalid(rawRequest(["GET / HTTP/1.0", "Host: a", "Host: b"])).status).toBe(STATUS_CODE.BAD_REQUEST);
    });
  });

  describe("com Transfer-Encoding", () => {
    it.each([
      { scenario: "sozinho", headLines: ["POST / HTTP/1.1", HOST, "Transfer-Encoding: chunked"] },
      {
        scenario: "junto com Content-Length, a combinação usada em request smuggling",
        headLines: ["POST / HTTP/1.1", HOST, "Content-Length: 5", "Transfer-Encoding: chunked"],
      },
    ])("responde 501 $scenario", ({ headLines }) => {
      expect(parseInvalid(rawRequest(headLines)).status).toBe(STATUS_CODE.NOT_IMPLEMENTED);
    });
  });

  describe("com limite de tamanho da cabeça", () => {
    it("aceita a cabeça com exatamente o tamanho máximo", () => {
      expect(parseRequest(headOfSize(MAX_HEAD_BYTES)).kind).toBe(PARSE_STATUS.COMPLETE);
    });

    it("responde 431 para a cabeça com um byte além do máximo", () => {
      const error = parseInvalid(headOfSize(MAX_HEAD_BYTES + ONE_BYTE));

      expect(error.status).toBe(STATUS_CODE.REQUEST_HEADER_FIELDS_TOO_LARGE);
    });

    it("aguarda a cabeça sem terminador enquanto ela ainda pode caber no limite", () => {
      const partialHead = headOfSize(MAX_HEAD_BYTES).subarray(0, MAX_HEAD_BYTES - ONE_BYTE);

      expect(parseRequest(partialHead).kind).toBe(PARSE_STATUS.INCOMPLETE);
    });

    it("responde 431 sem esperar o terminador quando a cabeça já não pode caber no limite", () => {
      const partialHead = headOfSize(MAX_HEAD_BYTES + ONE_BYTE).subarray(0, MAX_HEAD_BYTES);

      expect(parseInvalid(partialHead).status).toBe(STATUS_CODE.REQUEST_HEADER_FIELDS_TOO_LARGE);
    });
  });

  describe("com limite de tamanho do corpo", () => {
    it("aguarda o corpo com exatamente o tamanho máximo", () => {
      const raw = rawRequest(["POST / HTTP/1.1", HOST, `Content-Length: ${MAX_BODY_BYTES}`]);

      expect(parseRequest(raw).kind).toBe(PARSE_STATUS.INCOMPLETE);
    });

    it.each([
      { scenario: "um byte além do máximo", contentLength: String(MAX_BODY_BYTES + ONE_BYTE) },
      { scenario: "valor além da precisão de um número em JavaScript", contentLength: "99999999999999999999999" },
    ])("responde 413 antes de o corpo chegar, com $scenario", ({ contentLength }) => {
      const error = parseInvalid(rawRequest(["POST / HTTP/1.1", HOST, `Content-Length: ${contentLength}`]));

      expect(error.status).toBe(STATUS_CODE.CONTENT_TOO_LARGE);
    });
  });
});

function rawRequest(headLines: string[], body = ""): Buffer {
  return Buffer.from(headLines.join(CRLF) + HEAD_TERMINATOR + body);
}

// Monta uma cabeça válida com exatamente totalBytes, contando a linha vazia final.
function headOfSize(totalBytes: number): Buffer {
  const paddingLength = totalBytes - PADDED_HEAD_PREFIX.length - HEAD_TERMINATOR.length;
  return Buffer.from(PADDED_HEAD_PREFIX + PADDING_CHARACTER.repeat(paddingLength) + HEAD_TERMINATOR);
}

function parseValid(raw: Buffer): HttpRequest {
  return parseComplete(raw).request;
}

function parseComplete(raw: Buffer): CompleteResult {
  const result = parseRequest(raw);
  if (result.kind !== PARSE_STATUS.COMPLETE) {
    throw new Error(`Esperava requisição completa, mas o resultado foi: ${result.kind}`);
  }
  return result;
}

function parseInvalid(raw: Buffer): ProtocolError {
  const result = parseRequest(raw);
  if (result.kind !== PARSE_STATUS.INVALID) {
    throw new Error(`Esperava requisição inválida, mas o resultado foi: ${result.kind}`);
  }
  return result.error;
}
