import { describe, expect, it } from "vitest";
import { CRLF } from "../../src/http/constants.js";
import { parseResponse, type IncomingResponse, type ResponseContext } from "../../src/http/incoming-response.js";
import { MAX_RESPONSE_BODY_BYTES } from "../../src/http/limits.js";
import { PARSE_STATUS } from "../../src/http/parse-result.js";
import { STATUS_CODE } from "../../src/http/status.js";
import { serializeChunkedBody } from "../support/chunked.js";
import { rawResponse } from "../support/http-response.js";
import { expectComplete, expectInvalid } from "../support/parse-result.js";

const AFTER_GET: ResponseContext = { requestMethod: "GET", connectionClosed: false };
const AFTER_GET_AND_CLOSE: ResponseContext = { requestMethod: "GET", connectionClosed: true };
const AFTER_HEAD: ResponseContext = { requestMethod: "HEAD", connectionClosed: false };
const OK_WITH_BODY = rawResponse(["HTTP/1.1 200 OK", "Content-Length: 5"], "frevo");
const ONE_BYTE = 1;

describe("parseResponse", () => {
  describe("com a status line", () => {
    it("interpreta versão, status e reason phrase", () => {
      const response = parseValid(rawResponse(["HTTP/1.1 404 Not Found", "Content-Length: 0"]));

      expect(response).toMatchObject({ version: "HTTP/1.1", status: 404, reason: "Not Found" });
    });

    it("aceita a status line sem reason phrase", () => {
      expect(parseValid(rawResponse(["HTTP/1.1 204"])).reason).toBe("");
    });

    it("aceita uma resposta HTTP/1.0", () => {
      expect(parseValid(rawResponse(["HTTP/1.0 200 OK", "Content-Length: 0"])).version).toBe("HTTP/1.0");
    });

    it.each([
      { scenario: "versão desconhecida", statusLine: "HTTP/2 200 OK" },
      { scenario: "status com dois dígitos", statusLine: "HTTP/1.1 20 OK" },
      { scenario: "status fora das classes da RFC", statusLine: "HTTP/1.1 600 Desconhecido" },
      { scenario: "linha que não é uma status line", statusLine: "GET / HTTP/1.1" },
    ])("recusa $scenario", ({ statusLine }) => {
      expectRefused(rawResponse([statusLine]));
    });

    it("recusa uma resposta informativa (1xx), que não é a resposta final", () => {
      expectRefused(rawResponse(["HTTP/1.1 100 Continue"]));
    });
  });

  describe("com os cabeçalhos", () => {
    it("normaliza os nomes para minúsculas", () => {
      const response = parseValid(rawResponse(["HTTP/1.1 200 OK", "Content-Type: text/html", "Content-Length: 0"]));

      expect(response.headers.get("content-type")).toBe("text/html");
    });

    it("junta campos repetidos numa lista separada por vírgula", () => {
      const response = parseValid(rawResponse(["HTTP/1.1 200 OK", "Vary: Accept", "Vary: Origin", "Content-Length: 0"]));

      expect(response.headers.get("vary")).toBe("Accept, Origin");
    });

    it("guarda cada linha de cabeçalho como chegou, para ser repassada", () => {
      const response = parseValid(rawResponse(["HTTP/1.1 200 OK", "Set-Cookie: a=1", "Set-Cookie: b=2", "Content-Length: 0"]));

      expect(response.fields.filter((field) => field.name === "set-cookie").map((field) => field.value)).toEqual(["a=1", "b=2"]);
    });

    it("recusa uma linha de cabeçalho malformada", () => {
      expectRefused(rawResponse(["HTTP/1.1 200 OK", "Sem dois pontos"]));
    });
  });

  describe("com Content-Length", () => {
    it("lê o corpo pelo tamanho anunciado", () => {
      expect(parseValid(OK_WITH_BODY).body.toString()).toBe("frevo");
    });

    it("aguarda o corpo que ainda não chegou inteiro", () => {
      expect(parseResponse(OK_WITH_BODY.subarray(0, OK_WITH_BODY.length - ONE_BYTE), AFTER_GET).kind).toBe(PARSE_STATUS.INCOMPLETE);
    });

    it("consome só os bytes da resposta", () => {
      const result = expectComplete(parseResponse(Buffer.concat([OK_WITH_BODY, Buffer.from("sobra")]), AFTER_GET));

      expect(result.consumedBytes).toBe(OK_WITH_BODY.length);
    });

    it("recusa um corpo anunciado acima do limite, antes de ele chegar", () => {
      const head = rawResponse(["HTTP/1.1 200 OK", `Content-Length: ${MAX_RESPONSE_BODY_BYTES + ONE_BYTE}`]);

      expectRefused(head);
    });
  });

  describe("com Transfer-Encoding", () => {
    it("decodifica o corpo chunked", () => {
      const raw = rawResponse(["HTTP/1.1 200 OK", "Transfer-Encoding: chunked"], serializeChunkedBody(["fre", "vo"]));

      expect(parseValid(raw).body.toString()).toBe("frevo");
    });

    it.each([
      { scenario: "junto com Content-Length", headLines: ["Transfer-Encoding: chunked", "Content-Length: 5"] },
      { scenario: "com outra codificação além do chunked", headLines: ["Transfer-Encoding: gzip, chunked"] },
    ])("recusa a resposta $scenario", ({ headLines }) => {
      expectRefused(rawResponse(["HTTP/1.1 200 OK", ...headLines], serializeChunkedBody(["frevo"])));
    });
  });

  describe("sem Content-Length nem Transfer-Encoding", () => {
    const untilClose = rawResponse(["HTTP/1.1 200 OK"], "frevo");

    it("aguarda enquanto a conexão continua aberta", () => {
      expect(parseResponse(untilClose, AFTER_GET).kind).toBe(PARSE_STATUS.INCOMPLETE);
    });

    it("entrega como corpo tudo o que chegou até o fechamento da conexão", () => {
      expect(parseValid(untilClose, AFTER_GET_AND_CLOSE).body.toString()).toBe("frevo");
    });

    it("recusa, sem esperar o fechamento, um corpo que já passou do limite", () => {
      const oversized = Buffer.concat([rawResponse(["HTTP/1.1 200 OK"]), Buffer.alloc(MAX_RESPONSE_BODY_BYTES + ONE_BYTE)]);

      expectRefused(oversized);
    });
  });

  describe("com respostas que nunca têm corpo", () => {
    it("ignora o Content-Length na resposta a HEAD", () => {
      const result = expectComplete(parseResponse(rawResponse(["HTTP/1.1 200 OK", "Content-Length: 5"]), AFTER_HEAD));

      expect(result.response.body).toHaveLength(0);
    });

    it.each(["204 No Content", "304 Not Modified"])("não espera corpo para %s", (status) => {
      expect(parseValid(rawResponse([`HTTP/1.1 ${status}`])).body).toHaveLength(0);
    });
  });

  describe("com a conexão fechada antes do fim", () => {
    it.each([
      { scenario: "no meio da cabeça", raw: Buffer.from("HTTP/1.1 200 OK" + CRLF) },
      { scenario: "no meio do corpo", raw: OK_WITH_BODY.subarray(0, OK_WITH_BODY.length - ONE_BYTE) },
    ])("recusa a resposta cortada $scenario", ({ raw }) => {
      expect(expectInvalid(parseResponse(raw, AFTER_GET_AND_CLOSE)).status).toBe(STATUS_CODE.BAD_GATEWAY);
    });
  });
});

function parseValid(raw: Buffer, context = AFTER_GET): IncomingResponse {
  return expectComplete(parseResponse(raw, context)).response;
}

function expectRefused(raw: Buffer): void {
  expect(parseResponse(raw, AFTER_GET).kind).toBe(PARSE_STATUS.INVALID);
}
