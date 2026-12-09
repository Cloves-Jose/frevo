import { setTimeout as delay } from "node:timers/promises";
import { afterEach, describe, expect, it } from "vitest";
import { STATUS_CODE } from "../../src/http/status.js";
import { exchangeWithBackend, type BackendTimeouts, type ExchangeResult, type IncomingResponse } from "../../src/proxy/backend-exchange.js";
import {
  FIRST_EVENT,
  LONG_PAUSE_MS,
  neverReply,
  replyInPieces,
  replyWith,
  replyWithoutClosing,
  SECOND_EVENT,
  startFakeBackend,
  type BackendBehavior,
  type FakeBackend,
} from "../support/fake-backend.js";
import { HOST, rawRequest } from "../support/http-request.js";
import { rawResponse } from "../support/http-response.js";
import { LOCALHOST } from "../support/tcp-server.js";

const SHORT_TIMEOUTS: BackendTimeouts = { connectMs: 100, responseMs: 100 };
// O dobro do prazo de resposta de SHORT_TIMEOUTS.
const PAUSE_LONGER_THAN_RESPONSE_TIMEOUT_MS = 200;
// Bem maior que os buffers do stream e do kernel: sem backpressure, quase tudo se acumularia no stream do corpo.
const HUGE_BODY_BYTES = 16 * 1024 * 1024;
// Tempo para o backend enviar o que conseguir enquanto o corpo não é lido.
const BACKPRESSURE_SETTLE_MS = 300;

let backend: FakeBackend | undefined;

afterEach(async () => {
  await backend?.close();
  backend = undefined;
});

describe("exchangeWithBackend", () => {
  describe("com a cabeça da resposta", () => {
    it("entrega a resposta assim que a cabeça chega, com o corpo ainda chegando", async () => {
      const pieces = (await exchangeVia(replyInPieces([FIRST_EVENT, SECOND_EVENT], LONG_PAUSE_MS))).body[Symbol.asyncIterator]();

      expect(String((await pieces.next()).value)).toBe("data: um\n\n");
      await pieces.return?.();
    });

    it("responde 504 quando a cabeça não chega dentro do prazo", async () => {
      expect(expectFailure(await exchangeOutcomeVia(neverReply)).status).toBe(STATUS_CODE.GATEWAY_TIMEOUT);
    });

    it("responde 502 quando a conexão fecha antes do fim da cabeça", async () => {
      const failure = expectFailure(await exchangeOutcomeVia(replyWith(Buffer.from("HTTP/1.1 200 OK\r\nContent-"))));

      expect(failure.message).toBe(`O backend em ${LOCALHOST}:${backend?.port} fechou a conexão antes de terminar a resposta`);
    });
  });

  describe("com o corpo da resposta", () => {
    it("termina o corpo no tamanho anunciado, sem esperar o backend fechar a conexão", async () => {
      const created = rawResponse(["HTTP/1.1 201 Created", "Content-Length: 2"], "ok");

      expect(await readBody(await exchangeVia(replyWithoutClosing(created)))).toBe("ok");
    });

    it("termina o corpo da resposta a HEAD na cabeça, mesmo com Content-Length", async () => {
      const head = rawResponse(["HTTP/1.1 200 OK", "Content-Length: 5"]);

      expect(await readBody(await exchangeVia(replyWithoutClosing(head), "HEAD"))).toBe("");
    });

    it("entrega o corpo que vai até o fechamento da conexão", async () => {
      expect(await readBody(await exchangeVia(replyWith(rawResponse(["HTTP/1.1 200 OK"], "frevo"))))).toBe("frevo");
    });

    it("não aplica ao corpo o prazo de resposta, que vale até a cabeça chegar", async () => {
      const response = await exchangeVia(replyInPieces([FIRST_EVENT, SECOND_EVENT], PAUSE_LONGER_THAN_RESPONSE_TIMEOUT_MS));

      expect(await readBody(response)).toBe("data: um\n\ndata: dois\n\n");
    });

    it("para de ler o backend enquanto ninguém consome o corpo (backpressure)", async () => {
      const huge = rawResponse(["HTTP/1.1 200 OK", `Content-Length: ${HUGE_BODY_BYTES}`], "a".repeat(HUGE_BODY_BYTES));
      const { body } = await exchangeVia(replyWith(huge));

      await delay(BACKPRESSURE_SETTLE_MS);

      expect(body.readableLength).toBeLessThan(HUGE_BODY_BYTES / 4);
      body.destroy();
    });
  });

  describe("quando o corpo não chega inteiro", () => {
    it("interrompe o corpo, explicando o motivo, quando o backend fecha a conexão antes do fim", async () => {
      const response = await exchangeVia(replyWith(rawResponse(["HTTP/1.1 200 OK", "Content-Length: 10"], "curto")));

      await expect(readBody(response)).rejects.toThrow(`O backend em ${LOCALHOST}:${backend?.port} fechou a conexão antes de terminar a resposta`);
    });

    it("interrompe o corpo quando um chunk chega malformado", async () => {
      const chunked = rawResponse(["HTTP/1.1 200 OK", "Transfer-Encoding: chunked"], "3\r\nfrevo\r\n");

      await expect(readBody(await exchangeVia(replyWith(chunked)))).rejects.toThrow("não terminam com CRLF");
    });
  });
});

async function exchangeOutcomeVia(behave: BackendBehavior, method = "GET"): Promise<ExchangeResult> {
  backend = await startFakeBackend(behave);
  const request = { method, bytes: rawRequest([`${method} / HTTP/1.1`, HOST]) };

  return exchangeWithBackend({ backend: { host: LOCALHOST, port: backend.port }, timeouts: SHORT_TIMEOUTS }, request);
}

async function exchangeVia(behave: BackendBehavior, method = "GET"): Promise<IncomingResponse> {
  const outcome = await exchangeOutcomeVia(behave, method);
  if (!outcome.ok) {
    throw new Error(`A troca falhou: ${outcome.error.message}`);
  }
  return outcome.value;
}

function expectFailure(outcome: ExchangeResult): Extract<ExchangeResult, { ok: false }>["error"] {
  if (outcome.ok) {
    throw new Error("Esperava uma falha na troca");
  }
  return outcome.error;
}

async function readBody({ body }: IncomingResponse): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of body as AsyncIterable<Buffer>) {
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString();
}
