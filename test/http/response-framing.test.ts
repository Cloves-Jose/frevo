import { Readable } from "node:stream";
import { describe, expect, it, vi } from "vitest";
import { CRLF } from "../../src/http/constants.js";
import type { OpenEndedBody, ResponseBody } from "../../src/http/response.js";
import { STATUS_CODE } from "../../src/http/status.js";
import { acceptsChunkedResponse, chooseBodyFraming, type BodyFraming, type FramingOptions } from "../../src/http/response-framing.js";
import { buildRequest } from "../support/http-request.js";

const CHUNKED_ALLOWED: FramingOptions = { acceptsChunked: true };
const CHUNKED_REFUSED: FramingOptions = { acceptsChunked: false };
// Um tamanho que nenhum corpo de teste teria em memória: só faz sentido num corpo em stream.
const LARGE_STREAMED_BYTES = 1_000_000;

describe("chooseBodyFraming", () => {
  describe("com corpo de tamanho conhecido", () => {
    it("conta bytes, e não caracteres, num corpo de texto", () => {
      // "Olá" tem 3 caracteres, mas 4 bytes em UTF-8.
      expect(fieldsOf("Olá")).toEqual({ "content-length": "4" });
    });

    it("usa o tamanho de um corpo binário", () => {
      expect(fieldsOf(Buffer.from([0x00, 0xff, 0x80]))).toEqual({ "content-length": "3" });
    });

    it("gera zero para corpo vazio", () => {
      expect(fieldsOf("")).toEqual({ "content-length": "0" });
    });

    it("usa o tamanho anunciado de um corpo em stream, sem abri-lo", () => {
      const open = vi.fn(() => Readable.from([]));

      expect(fieldsOf({ length: LARGE_STREAMED_BYTES, open })).toEqual({ "content-length": String(LARGE_STREAMED_BYTES) });
      expect(open).not.toHaveBeenCalled();
    });

    it("mantém a conexão disponível", () => {
      expect(frameBody("ok", CHUNKED_REFUSED).closesConnection).toBe(false);
    });
  });

  describe("com corpo de tamanho desconhecido para quem aceita chunked", () => {
    it("anuncia Transfer-Encoding: chunked, sem Content-Length", () => {
      expect(fieldsOf(openEndedBody(["frevo"]))).toEqual({ "transfer-encoding": "chunked" });
    });

    it("envia cada pedaço como um chunk e termina com o último chunk", async () => {
      const framing = frameBody(openEndedBody(["fre", "vo"]), CHUNKED_ALLOWED);

      expect(await writtenBy(framing)).toBe(`3${CRLF}fre${CRLF}2${CRLF}vo${CRLF}0${CRLF}${CRLF}`);
    });

    it("pula os pedaços vazios, que encerrariam o corpo antes da hora", async () => {
      const framing = frameBody(openEndedBody(["fre", "", "vo"]), CHUNKED_ALLOWED);

      expect(await writtenBy(framing)).toBe(`3${CRLF}fre${CRLF}2${CRLF}vo${CRLF}0${CRLF}${CRLF}`);
    });
  });

  describe("com status que nunca tem corpo", () => {
    it.each([STATUS_CODE.NO_CONTENT, STATUS_CODE.NOT_MODIFIED])("não anuncia tamanho nem codificação para %s", (status) => {
      expect(chooseBodyFraming({ status, body: "" }, CHUNKED_ALLOWED).fields.size).toBe(0);
    });

    it("não escreve corpo", async () => {
      expect(await writtenBy(chooseBodyFraming({ status: STATUS_CODE.NO_CONTENT, body: "ignorado" }, CHUNKED_ALLOWED))).toBe("");
    });
  });

  describe("com corpo de tamanho desconhecido para quem não aceita chunked", () => {
    it("não anuncia tamanho nem codificação", () => {
      expect(frameBody(openEndedBody(["frevo"]), CHUNKED_REFUSED).fields.size).toBe(0);
    });

    it("marca o fim do corpo com o fechamento da conexão", () => {
      expect(frameBody(openEndedBody(["frevo"]), CHUNKED_REFUSED).closesConnection).toBe(true);
    });

    it("envia os pedaços sem moldura", async () => {
      expect(await writtenBy(frameBody(openEndedBody(["fre", "vo"]), CHUNKED_REFUSED))).toBe("frevo");
    });
  });
});

describe("acceptsChunkedResponse", () => {
  it.each([
    { version: "HTTP/1.1", accepts: true },
    { version: "HTTP/1.0", accepts: false },
  ])("decide $accepts para um cliente $version", ({ version, accepts }) => {
    expect(acceptsChunkedResponse(buildRequest({ version }))).toBe(accepts);
  });
});

function frameBody(body: ResponseBody, options: FramingOptions): BodyFraming {
  return chooseBodyFraming({ status: STATUS_CODE.OK, body }, options);
}

function fieldsOf(body: ResponseBody): Record<string, string> {
  return Object.fromEntries(frameBody(body, CHUNKED_ALLOWED).fields);
}

function openEndedBody(pieces: string[]): OpenEndedBody {
  return { open: () => Readable.from(pieces.map((piece) => Buffer.from(piece))) };
}

async function writtenBy(framing: BodyFraming): Promise<string> {
  const written: Array<string | Buffer> = [];
  await framing.writeBody(async (data) => {
    written.push(data);
  });
  return written.join("");
}
