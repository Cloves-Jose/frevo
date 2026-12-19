import { setTimeout as delay } from "node:timers/promises";
import { afterEach, describe, expect, it } from "vitest";
import { STATUS_CODE } from "../../src/http/status.js";
import {
  RESPONSE_KIND,
  type BackendRequest,
  type ExchangeResult,
  type ResponseWithBody,
  type SwitchedConnection,
} from "../../src/proxy/backend-exchange.js";
import { exchangeWithBackend } from "../../src/proxy/connection-choice.js";
import { ConnectionPool } from "../../src/proxy/connection-pool.js";
import {
  FIRST_EVENT,
  LONG_PAUSE_MS,
  neverReply,
  replyInPieces,
  replyWith,
  replyWithoutClosing,
  SECOND_EVENT,
  startFakeBackend,
  SWITCH_TO_WEBSOCKET,
  type BackendBehavior,
  type FakeBackend,
} from "../support/fake-backend.js";
import { HOST, rawRequest } from "../support/http-request.js";
import { rawResponse } from "../support/http-response.js";
import { TEST_LOCALE, failingWith } from "../support/language.js";
import { SHORT_TIMEOUTS } from "../support/proxy-settings.js";
import { LOCALHOST } from "../support/tcp-server.js";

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

      expect(failure.message[TEST_LOCALE]).toBe(`O backend em ${LOCALHOST}:${backend?.port} fechou a conexão antes de terminar a resposta`);
    });
  });

  describe("com respostas provisórias (1xx) antes da final", () => {
    const EARLY_HINTS = rawResponse(["HTTP/1.1 103 Early Hints", "Link: </app.css>; rel=preload"]);
    const CREATED = rawResponse(["HTTP/1.1 201 Created", "Content-Length: 2"], "ok");
    // Tudo num pacote só: com uma chamada recursiva por resposta, a pilha do processo estouraria.
    const MANY_INTERIM_RESPONSES = 20_000;

    it("entrega a resposta final que vem no mesmo pacote", async () => {
      const response = await exchangeVia(replyWithoutClosing(Buffer.concat([EARLY_HINTS, CREATED])));

      expect(response.head.status).toBe(201);
      expect(await readBody(response)).toBe("ok");
    });

    it("espera a resposta final que vem depois", async () => {
      expect((await exchangeVia(replyInPieces([EARLY_HINTS, CREATED], 20))).head.status).toBe(201);
    });

    it("aceita muitas delas em sequência", async () => {
      const interim = Buffer.from("HTTP/1.1 102\r\n\r\n".repeat(MANY_INTERIM_RESPONSES));

      expect((await exchangeVia(replyWith(Buffer.concat([interim, CREATED])))).head.status).toBe(201);
    });

    it("responde 502 quando a conexão fecha sem a resposta final", async () => {
      expect(expectFailure(await exchangeOutcomeVia(replyWith(EARLY_HINTS))).status).toBe(STATUS_CODE.BAD_GATEWAY);
    });

    it("responde 504 quando a resposta final não chega dentro do prazo", async () => {
      expect(expectFailure(await exchangeOutcomeVia(replyWithoutClosing(EARLY_HINTS))).status).toBe(STATUS_CODE.GATEWAY_TIMEOUT);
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

  describe("com a troca de protocolo", () => {
    it("entrega a conexão pausada, com os bytes que vieram depois do 101, quando o backend aceita o WebSocket", async () => {
      const switched = await switchVia(replyWithoutClosing(Buffer.concat([SWITCH_TO_WEBSOCKET, Buffer.from("primeiro frame")])));

      expect(switched.received.toString()).toBe("primeiro frame");
      expect(switched.socket.isPaused()).toBe(true);
      switched.socket.destroy();
    });

    it("aceita o 101 que vem depois de uma resposta provisória", async () => {
      const switched = await switchVia(replyWithoutClosing(Buffer.concat([rawResponse(["HTTP/1.1 103 Early Hints"]), SWITCH_TO_WEBSOCKET])));

      expect(switched.head.status).toBe(STATUS_CODE.SWITCHING_PROTOCOLS);
      switched.socket.destroy();
    });

    it.each([
      { scenario: "a uma requisição que não pediu a troca", response: SWITCH_TO_WEBSOCKET, upgradesToWebSocket: false },
      {
        scenario: "que troca para outro protocolo",
        response: rawResponse(["HTTP/1.1 101 Switching Protocols", "Connection: Upgrade", "Upgrade: h2c"]),
        upgradesToWebSocket: true,
      },
    ])("responde 502 a um 101 $scenario", async ({ response, upgradesToWebSocket }) => {
      const outcome = await exchangeOutcomeVia(replyWithoutClosing(response), { method: "GET", upgradesToWebSocket });

      expect(expectFailure(outcome).status).toBe(STATUS_CODE.BAD_GATEWAY);
    });
  });

  describe("quando o corpo não chega inteiro", () => {
    it("interrompe o corpo, explicando o motivo, quando o backend fecha a conexão antes do fim", async () => {
      const response = await exchangeVia(replyWith(rawResponse(["HTTP/1.1 200 OK", "Content-Length: 10"], "curto")));

      await expect(readBody(response)).rejects.toMatchObject(failingWith(`O backend em ${LOCALHOST}:${backend?.port} fechou a conexão antes de terminar a resposta`));
    });

    it("interrompe o corpo quando um chunk chega malformado", async () => {
      const chunked = rawResponse(["HTTP/1.1 200 OK", "Transfer-Encoding: chunked"], "3\r\nfrevo\r\n");

      await expect(readBody(await exchangeVia(replyWith(chunked)))).rejects.toMatchObject(failingWith("não terminam com CRLF"));
    });
  });
});

type RequestShape = Omit<BackendRequest, "bytes">;

async function exchangeOutcomeVia(behave: BackendBehavior, shape: RequestShape = { method: "GET", upgradesToWebSocket: false }): Promise<ExchangeResult> {
  backend = await startFakeBackend(behave);
  const request = { ...shape, bytes: rawRequest([`${shape.method} / HTTP/1.1`, HOST]) };

  const settings = { backend: { host: LOCALHOST, port: backend.port }, connections: new ConnectionPool(), timeouts: SHORT_TIMEOUTS, relayInterim: () => undefined };
  return exchangeWithBackend(settings, request);
}

async function exchangeVia(behave: BackendBehavior, method = "GET"): Promise<ResponseWithBody> {
  const outcome = await exchangeOutcomeVia(behave, { method, upgradesToWebSocket: false });
  if (!outcome.ok || outcome.value.kind !== RESPONSE_KIND.WITH_BODY) {
    throw new Error("Esperava uma resposta com corpo");
  }
  return outcome.value;
}

async function switchVia(behave: BackendBehavior): Promise<SwitchedConnection> {
  const outcome = await exchangeOutcomeVia(behave, { method: "GET", upgradesToWebSocket: true });
  if (!outcome.ok || outcome.value.kind !== RESPONSE_KIND.SWITCHED) {
    throw new Error("Esperava a conexão entregue depois de um 101");
  }
  return outcome.value;
}

function expectFailure(outcome: ExchangeResult): Extract<ExchangeResult, { ok: false }>["error"] {
  if (outcome.ok) {
    throw new Error("Esperava uma falha na troca");
  }
  return outcome.error;
}

async function readBody({ body }: ResponseWithBody): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of body as AsyncIterable<Buffer>) {
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString();
}
