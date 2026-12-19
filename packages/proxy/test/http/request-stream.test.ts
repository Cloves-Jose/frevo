import { describe, expect, it, vi } from "vitest";
import { ChunkedDecoder } from "../../src/http/chunked.js";
import { CRLF } from "../../src/http/constants.js";
import { MAX_HEAD_BYTES } from "../../src/http/limits.js";
import { PARSE_STATUS } from "../../src/http/parse-result.js";
import { RequestStream } from "../../src/http/request-stream.js";
import { STATUS_CODE } from "../../src/http/status.js";
import { serializeChunkedBody } from "../support/chunked.js";
import { HOST, rawRequest } from "../support/http-request.js";
import { expectComplete, expectInvalid } from "../support/parse-result.js";

const HEALTH_REQUEST = rawRequest(["GET /health HTTP/1.1", HOST]);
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
    expect(expectComplete(stream.next()).request.target).toBe("/health");
  });

  it("extrai em ordem várias requisições recebidas de uma vez (pipelining)", () => {
    const stream = new RequestStream();
    const rootRequest = rawRequest(["GET / HTTP/1.1", HOST]);
    const notFoundRequest = rawRequest(["GET /nada HTTP/1.1", HOST]);
    stream.append(Buffer.concat([HEALTH_REQUEST, rootRequest, notFoundRequest]));

    expect(expectComplete(stream.next()).request.target).toBe("/health");
    expect(expectComplete(stream.next()).request.target).toBe("/");
    expect(expectComplete(stream.next()).request.target).toBe("/nada");
    expect(stream.next().kind).toBe(PARSE_STATUS.INCOMPLETE);
  });

  it("guarda a sobra de uma requisição parcial até o resto chegar", () => {
    const stream = new RequestStream();
    const split = HEALTH_REQUEST.length - 1;

    stream.append(Buffer.concat([HEALTH_REQUEST, HEALTH_REQUEST.subarray(0, split)]));
    expect(expectComplete(stream.next()).request.target).toBe("/health");
    expect(stream.next().kind).toBe(PARSE_STATUS.INCOMPLETE);

    stream.append(HEALTH_REQUEST.subarray(split));
    expect(expectComplete(stream.next()).request.target).toBe("/health");
  });

  it("monta o corpo partido no meio de um caractere UTF-8", () => {
    const stream = new RequestStream();
    const raw = rawRequest(["POST / HTTP/1.1", HOST, "Content-Length: 5"], "olá!");
    // O "á" ocupa os dois penúltimos bytes; cortar antes do último deles parte o caractere ao meio.
    const insideAccentedCharacter = raw.length - 2;

    stream.append(raw.subarray(0, insideAccentedCharacter));
    stream.append(raw.subarray(insideAccentedCharacter));

    expect(expectComplete(stream.next()).request.body.toString()).toBe("olá!");
  });

  describe("com um corpo chunked que chega em vários pedaços", () => {
    const CHUNKED_HEAD = ["POST / HTTP/1.1", HOST, "Transfer-Encoding: chunked"];
    const UPLOAD = rawRequest(CHUNKED_HEAD, serializeChunkedBody(["fre", "vo"]));

    function appendInBytes(stream: RequestStream, raw: Buffer): void {
      for (const byte of raw) {
        expect(stream.next().kind).toBe(PARSE_STATUS.INCOMPLETE);
        stream.append(Buffer.from([byte]));
      }
    }

    it("monta o corpo recebido um byte de cada vez", () => {
      const stream = new RequestStream();
      appendInBytes(stream, UPLOAD);

      expect(expectComplete(stream.next()).request.body.toString()).toBe("frevo");
    });

    it("decodifica cada byte uma vez só, e não o corpo desde o começo a cada pedaço", () => {
      const decode = vi.spyOn(ChunkedDecoder.prototype, "decode");
      appendInBytes(new RequestStream(), UPLOAD);
      const decodedBytes = decode.mock.calls.reduce((total, [received]) => total + received.length, 0);
      decode.mockRestore();

      expect(decodedBytes).toBeLessThanOrEqual(serializeChunkedBody(["fre", "vo"]).length);
    });

    it("começa a próxima requisição do zero, inclusive outro corpo chunked", () => {
      const stream = new RequestStream();
      appendInBytes(stream, UPLOAD);
      stream.append(rawRequest(CHUNKED_HEAD, serializeChunkedBody(["passo"])));
      stream.next();

      expect(expectComplete(stream.next()).request.body.toString()).toBe("passo");
    });

    it("entrega numa recusa todos os bytes recebidos, inclusive os já decodificados", () => {
      const stream = new RequestStream();
      const broken = rawRequest(CHUNKED_HEAD, "3\r\nfreXX");
      appendInBytes(stream, broken);

      expect(stream.next().kind).toBe(PARSE_STATUS.INVALID);
      expect(stream.takePendingBytes()).toEqual(broken);
    });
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

    expect(expectInvalid(stream.next()).status).toBe(STATUS_CODE.REQUEST_HEADER_FIELDS_TOO_LARGE);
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

  it("não altera o corpo de uma requisição já lida com os bytes que chegam depois", () => {
    const stream = new RequestStream();
    stream.append(rawRequest(["POST / HTTP/1.1", HOST, "Content-Length: 4"], "olá"));
    const { request } = expectComplete(stream.next());

    stream.append(HEALTH_REQUEST);
    stream.append(HEALTH_REQUEST);

    expect(request.body.toString()).toBe("olá");
  });

  it("continua informando a requisição inválida em vez de descartá-la", () => {
    const stream = new RequestStream();
    stream.append(rawRequest(["GET / HTTP/1.1", "Host : x"]));

    expect(stream.next().kind).toBe(PARSE_STATUS.INVALID);
    expect(stream.next().kind).toBe(PARSE_STATUS.INVALID);
  });

  describe("ao entregar os bytes pendentes", () => {
    it("entrega o que chegou depois da última requisição lida", () => {
      const stream = new RequestStream();
      stream.append(Buffer.concat([HEALTH_REQUEST, Buffer.from("outro protocolo")]));
      stream.next();

      expect(stream.takePendingBytes().toString()).toBe("outro protocolo");
    });

    it("fica sem bytes pendentes depois de entregá-los", () => {
      const stream = new RequestStream();
      stream.append(Buffer.from("outro protocolo"));
      stream.takePendingBytes();

      expect(stream.hasPendingBytes()).toBe(false);
    });
  });
});
