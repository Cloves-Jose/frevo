import { describe, expect, it } from "vitest";
import { CRLF, HEAD_TERMINATOR } from "../../src/http/constants.js";
import { PARSE_STATUS, type ParseResult } from "../../src/http/request.js";
import { RequestStream } from "../../src/http/request-stream.js";
import { STATUS_CODE } from "../../src/http/status.js";

const HEALTH_REQUEST = rawRequest(["GET /health HTTP/1.1", "Host: localhost"]);
// O mesmo limite de src/http/request.ts, alcançado em pedaços como chegaria de um cliente lento.
const MAX_HEAD_BYTES = 16 * 1024;
const HEAD_PIECE_PADDING_BYTES = 1000;
const HEAD_PIECE = Buffer.from("X-Padding: " + "a".repeat(HEAD_PIECE_PADDING_BYTES) + CRLF);

describe("RequestStream", () => {
  it("aguarda bytes enquanto nada foi recebido", () => {
    expect(new RequestStream().next().kind).toBe(PARSE_STATUS.INCOMPLETE);
  });

  it("monta uma requisição recebida em vários pedaços", () => {
    const stream = new RequestStream();
    const middle = HEALTH_REQUEST.length / 2;

    stream.append(HEALTH_REQUEST.subarray(0, middle));
    expect(stream.next().kind).toBe(PARSE_STATUS.INCOMPLETE);

    stream.append(HEALTH_REQUEST.subarray(middle));
    expect(targetOf(stream.next())).toBe("/health");
  });

  it("extrai em ordem várias requisições recebidas de uma vez (pipelining)", () => {
    const stream = new RequestStream();
    const rootRequest = rawRequest(["GET / HTTP/1.1", "Host: localhost"]);
    const notFoundRequest = rawRequest(["GET /nada HTTP/1.1", "Host: localhost"]);
    stream.append(Buffer.concat([HEALTH_REQUEST, rootRequest, notFoundRequest]));

    expect(targetOf(stream.next())).toBe("/health");
    expect(targetOf(stream.next())).toBe("/");
    expect(targetOf(stream.next())).toBe("/nada");
    expect(stream.next().kind).toBe(PARSE_STATUS.INCOMPLETE);
  });

  it("guarda a sobra de uma requisição parcial até o resto chegar", () => {
    const stream = new RequestStream();
    const split = HEALTH_REQUEST.length - 1;

    stream.append(Buffer.concat([HEALTH_REQUEST, HEALTH_REQUEST.subarray(0, split)]));
    expect(targetOf(stream.next())).toBe("/health");
    expect(stream.next().kind).toBe(PARSE_STATUS.INCOMPLETE);

    stream.append(HEALTH_REQUEST.subarray(split));
    expect(targetOf(stream.next())).toBe("/health");
  });

  it("monta o corpo partido no meio de um caractere UTF-8", () => {
    const stream = new RequestStream();
    const raw = rawRequest(["POST / HTTP/1.1", "Host: localhost", "Content-Length: 5"], "olá!");
    // O "á" ocupa os dois penúltimos bytes; cortar antes do último deles parte o caractere ao meio.
    const insideAccentedCharacter = raw.length - 2;

    stream.append(raw.subarray(0, insideAccentedCharacter));
    stream.append(raw.subarray(insideAccentedCharacter));

    expect(bodyOf(stream.next())).toBe("olá!");
  });

  it("rejeita com 431 a cabeça que ultrapassa o limite ao longo de vários pedaços", () => {
    const stream = new RequestStream();
    stream.append(Buffer.from("GET / HTTP/1.1" + CRLF));

    let receivedBytes = 0;
    while (receivedBytes < MAX_HEAD_BYTES) {
      expect(stream.next().kind).toBe(PARSE_STATUS.INCOMPLETE);
      stream.append(HEAD_PIECE);
      receivedBytes += HEAD_PIECE.length;
    }

    expect(statusOf(stream.next())).toBe(STATUS_CODE.REQUEST_HEADER_FIELDS_TOO_LARGE);
  });

  describe("informando se há uma requisição começada", () => {
    it("não tem bytes pendentes antes de receber qualquer coisa", () => {
      expect(new RequestStream().hasPendingBytes()).toBe(false);
    });

    it("tem bytes pendentes com uma requisição pela metade", () => {
      const stream = new RequestStream();
      stream.append(HEALTH_REQUEST.subarray(0, HEALTH_REQUEST.length - 1));

      expect(stream.next().kind).toBe(PARSE_STATUS.INCOMPLETE);
      expect(stream.hasPendingBytes()).toBe(true);
    });

    it("fica sem bytes pendentes depois de extrair a última requisição completa", () => {
      const stream = new RequestStream();
      stream.append(HEALTH_REQUEST);
      stream.next();

      expect(stream.hasPendingBytes()).toBe(false);
    });

    it("mantém bytes pendentes quando sobra o começo da próxima requisição", () => {
      const stream = new RequestStream();
      stream.append(Buffer.concat([HEALTH_REQUEST, HEALTH_REQUEST.subarray(0, 1)]));
      stream.next();

      expect(stream.hasPendingBytes()).toBe(true);
    });
  });

  it("continua informando a requisição inválida em vez de descartá-la", () => {
    const stream = new RequestStream();
    stream.append(rawRequest(["GET / HTTP/1.1", "Host : x"]));

    expect(stream.next().kind).toBe(PARSE_STATUS.INVALID);
    expect(stream.next().kind).toBe(PARSE_STATUS.INVALID);
  });
});

function rawRequest(headLines: string[], body = ""): Buffer {
  return Buffer.from(headLines.join(CRLF) + HEAD_TERMINATOR + body);
}

function targetOf(result: ParseResult): string {
  if (result.kind !== PARSE_STATUS.COMPLETE) {
    throw new Error(`Esperava requisição completa, mas o resultado foi: ${result.kind}`);
  }
  return result.request.target;
}

function bodyOf(result: ParseResult): string {
  if (result.kind !== PARSE_STATUS.COMPLETE) {
    throw new Error(`Esperava requisição completa, mas o resultado foi: ${result.kind}`);
  }
  return result.request.body.toString();
}

function statusOf(result: ParseResult): number {
  if (result.kind !== PARSE_STATUS.INVALID) {
    throw new Error(`Esperava requisição inválida, mas o resultado foi: ${result.kind}`);
  }
  return result.error.status;
}
