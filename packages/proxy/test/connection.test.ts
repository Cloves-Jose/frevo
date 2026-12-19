import net from "node:net";
import { PassThrough, Readable } from "node:stream";
import { setTimeout as delay } from "node:timers/promises";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { ConnectionTimeouts } from "../src/connection.js";
import type { RequestHandler } from "../src/http/handler.js";
import { CRLF, HEAD_TERMINATOR } from "../src/http/constants.js";
import type { HttpRequest } from "../src/http/request.js";
import type { HttpResponse, ProtocolSwitch } from "../src/http/response.js";
import { STATUS_CODE } from "../src/http/status.js";
import { createHttpServer } from "../src/server.js";
import type { Clock } from "../src/shared/clock.js";
import { bodyOf, splitResponses, statusOf } from "./support/http-response.js";
import { LogBook } from "./support/log-book.js";
import { receiveUntilClosed, receiveUntilContains } from "./support/tcp-client.js";
import { closeServer, LOCALHOST, listenOnFreePort, silenceServerLogs } from "./support/tcp-server.js";

// Um handler controlado pelo teste no lugar das rotas da aplicação: falhar, demorar ou devolver
// um corpo defeituoso de propósito, o que as rotas reais nunca fazem.
const handle = vi.fn<RequestHandler>();

const SLOW_HANDLER_MS = 50;
const SECOND_WRITE_DELAY_MS = 10;
const SHORT_TIMEOUTS: ConnectionTimeouts = { idleMs: 200, requestMs: 500 };
const HUGE_BODY_CHUNK_BYTES = 64 * 1024;
// Bem maior que o que os buffers do kernel e do Node aguentam: o envio trava se o cliente não ler.
const HUGE_BODY_CHUNK_COUNT = 1024;
const STALLED_CONNECTION_DEADLINE_MS = 2_000;
// O dobro do idleMs de SHORT_TIMEOUTS.
const HANDLER_SLOWER_THAN_IDLE_MS = 400;
const CLOCK_STEP_MS = 40;

let server: net.Server;
let port: number;
let logger: LogBook;

beforeAll(async () => {
  silenceServerLogs();
  logger = new LogBook();
  server = createHttpServer(handle, { logger });
  port = await listenOnFreePort(server);
});

afterAll(async () => {
  await closeServer(server);
});

afterEach(() => {
  handle.mockReset();
  logger.lines.splice(0);
});

describe("HttpConnection", () => {
  it("entrega ao handler o endereço de onde veio a conexão", async () => {
    handle.mockImplementation(async (_request, connection) => ok(connection.remoteAddress));

    const responses = await exchange([requestTo("/quem-sou", "close")]);

    expect(responses.map(bodyOf)).toEqual([LOCALHOST]);
  });

  // RFC 9110 §10.1.1: o cliente manda só a cabeça e espera o 100 para enviar o corpo.
  describe("com Expect: 100-continue", () => {
    const CONTINUE = "HTTP/1.1 100 Continue" + HEAD_TERMINATOR;
    const PAUSE_BEFORE_BODY_MS = 30;

    function headOf(lines: string[], version = "HTTP/1.1"): string {
      return [`POST /upload ${version}`, "Host: localhost", "Connection: close", ...lines].join(CRLF) + HEAD_TERMINATOR;
    }

    function answersTo(pieces: string[]): Promise<string> {
      handle.mockImplementation(async (request) => ok(request.body.toString()));
      return receiveUntilClosed({ port, pieces, pauseMs: PAUSE_BEFORE_BODY_MS });
    }

    it("pede o corpo com 100 Continue antes de responder", async () => {
      const received = await answersTo([headOf(["Expect: 100-continue", "Content-Length: 5"]), "frevo"]);

      expect(received.startsWith(CONTINUE + "HTTP/1.1 200 OK")).toBe(true);
    });

    it("pede o corpo uma vez só, mesmo que ele chegue em vários pedaços", async () => {
      const received = await answersTo([headOf(["Expect: 100-Continue", "Transfer-Encoding: chunked"]), "3\r\nfre", "\r\n2\r\nvo\r\n", "0\r\n\r\n"]);

      expect(received.split(CONTINUE)).toHaveLength(2);
      expect(received.endsWith("frevo")).toBe(true);
    });

    it.each([
      { scenario: "quando o corpo já começou a chegar", pieces: [headOf(["Expect: 100-continue", "Content-Length: 5"]) + "fre", "vo"] },
      { scenario: "sem o Expect", pieces: [headOf(["Content-Length: 5"]), "frevo"] },
      { scenario: "a um cliente HTTP/1.0, que não conhece o 100", pieces: [headOf(["Expect: 100-continue", "Content-Length: 5"], "HTTP/1.0"), "frevo"] },
    ])("não envia o 100 $scenario", async ({ pieces }) => {
      expect((await answersTo(pieces)).startsWith("HTTP/1.1 200 OK")).toBe(true);
    });

    it("recusa com 413 o corpo grande demais, sem pedi-lo", async () => {
      const received = await answersTo([headOf(["Expect: 100-continue", "Content-Length: 99999999"])]);

      expect(received.startsWith("HTTP/1.1 413")).toBe(true);
    });

    it("pede o corpo só depois de responder às requisições anteriores da conexão", async () => {
      handle.mockImplementation(async (request) => {
        await delay(SLOW_HANDLER_MS);
        return ok(request.target);
      });
      const pieces = [requestTo("/primeira", "keep-alive") + headOf(["Expect: 100-continue", "Content-Length: 5"]), "", "", "", "frevo"];
      const received = await receiveUntilClosed({ port, pieces, pauseMs: PAUSE_BEFORE_BODY_MS });

      expect(received.indexOf(CONTINUE)).toBeGreaterThan(received.indexOf("/primeira"));
    });
  });

  describe("com uma resposta provisória do handler", () => {
    const EARLY_HINTS = { status: 103, headers: new Map([["link", "</app.css>; rel=preload"], ["content-length", "9"]]) };

    it("a envia ao cliente antes da resposta final, sem campos de enquadramento", async () => {
      handle.mockImplementation(async (_request, connection) => {
        connection.sendInterim?.(EARLY_HINTS);
        return ok("final");
      });
      const received = await receiveUntilClosed({ port, pieces: [requestTo("/", "close")] });

      expect(received.startsWith(`HTTP/1.1 103 ${CRLF}link: </app.css>; rel=preload${HEAD_TERMINATOR}HTTP/1.1 200 OK`)).toBe(true);
    });

    it("não a oferece a um cliente HTTP/1.0, que a tomaria pela resposta final", async () => {
      handle.mockImplementation(async (_request, connection) => ok(String(connection.sendInterim === undefined)));
      const received = await receiveUntilClosed({ port, pieces: ["GET / HTTP/1.0" + HEAD_TERMINATOR] });

      expect(bodyOf(received)).toBe("true");
    });
  });

  it("entrega ao handler a porta de onde veio a conexão", async () => {
    handle.mockImplementation(async (_request, connection) => ok(String(connection.remotePort)));

    const [response] = await exchange([requestTo("/qual-porta", "close")]);

    expect(Number(bodyOf(response ?? ""))).toBeGreaterThan(0);
  });

  it("conta zero de espera para a requisição que chegou inteira de uma vez", async () => {
    handle.mockImplementation(async (_request, connection) => ok(String(connection.receiveMs)));

    const responses = await exchange([requestTo("/de-uma-vez", "close")]);

    expect(responses.map(bodyOf)).toEqual(["0"]);
  });

  it("conta quanto a requisição que chegou em pedaços esperou pelo resto", async () => {
    const clocked = createHttpServer(handle, { logger, clock: advancingOnEveryRead(CLOCK_STEP_MS) });
    const clockedPort = await listenOnFreePort(clocked);
    handle.mockImplementation(async (_request, connection) => ok(String(connection.receiveMs)));
    const request = requestTo("/em-pedacos", "close");

    const responses = await exchangeWith(clockedPort, [request.slice(0, 10), request.slice(10)], SECOND_WRITE_DELAY_MS);
    await closeServer(clocked);

    expect(responses.map(bodyOf)).toEqual([String(CLOCK_STEP_MS)]);
  });

  it("responde 500 quando o handler falha e continua atendendo na mesma conexão", async () => {
    handle.mockRejectedValueOnce(new Error("falha no handler")).mockResolvedValueOnce(ok("depois da falha"));

    const responses = await exchange([requestTo("/falha") + requestTo("/segue", "close")]);

    expect(responses.map(statusOf)).toEqual(["500", "200"]);
    expect(responses[1]).toContain("depois da falha");
  });

  it("loga a falha do handler como erro, com o stack trace", async () => {
    handle.mockRejectedValueOnce(new Error("falha no handler"));

    await exchange([requestTo("/falha", "close")]);

    expect(logger.at("error")).toEqual([
      { level: "error", message: `Falha ao atender a requisição de ${LOCALHOST}`, fields: { error: "falha no handler", stack: expect.stringContaining("Error: falha no handler") } },
    ]);
  });

  it("não loga a requisição atendida, que é papel do registro do tráfego", async () => {
    handle.mockResolvedValue(ok("oi"));

    await exchange([requestTo("/", "close")]);

    expect(logger.lines.filter(({ level }) => level !== "debug")).toEqual([]);
  });

  it("deixa no detalhe do debug a recusa, que o registro do tráfego também conta", async () => {
    await exchange([`LIXO${HEAD_TERMINATOR}`]);

    expect(logger.at("debug").map(({ message }) => message)).toContainEqual(expect.stringContaining("recusada com 400"));
  });

  it("mantém a ordem das respostas quando a primeira demora mais que a segunda", async () => {
    handle.mockImplementation(answerSlowlyFor("/lenta"));

    const responses = await exchange([requestTo("/lenta") + requestTo("/rapida", "close")]);

    expect(responses.map(bodyOf)).toEqual(["/lenta", "/rapida"]);
  });

  it("atende, em ordem, a requisição que chegou enquanto outra ainda estava sendo respondida", async () => {
    handle.mockImplementation(answerSlowlyFor("/lenta"));

    const responses = await exchange([requestTo("/lenta"), requestTo("/chegou-depois", "close")], SECOND_WRITE_DELAY_MS);

    expect(responses.map(bodyOf)).toEqual(["/lenta", "/chegou-depois"]);
  });

  it("derruba a conexão quando o corpo tem menos bytes que o Content-Length anunciado", async () => {
    handle.mockResolvedValue({ status: STATUS_CODE.OK, body: { length: 100, open: () => Readable.from([Buffer.from("só 10 b")]) } });

    const responses = await exchange([requestTo("/curto") + requestTo("/nunca-respondida")]);

    expect(responses).toHaveLength(1);
    expect(responses[0]).toContain("content-length: 100");
    expect(responses[0]?.endsWith("só 10 b")).toBe(true);
  });
});

describe("HttpConnection com corpo de tamanho desconhecido", () => {
  it("envia em chunks para um cliente HTTP/1.1 e mantém a conexão", async () => {
    handle.mockResolvedValueOnce(openEnded(["fre", "vo"])).mockResolvedValueOnce(ok("depois do chunked"));

    const responses = await exchange([requestTo("/eventos") + requestTo("/segue", "close")]);

    expect(responses.map(bodyOf)).toEqual([`3${CRLF}fre${CRLF}2${CRLF}vo${CRLF}0${CRLF}${CRLF}`, "depois do chunked"]);
  });

  it("envia o corpo sem moldura para um cliente HTTP/1.0 e marca o fim fechando a conexão", async () => {
    handle.mockResolvedValue(openEnded(["fre", "vo"]));

    const responses = await exchange([`GET /eventos HTTP/1.0${CRLF}Connection: keep-alive${HEAD_TERMINATOR}`]);

    expect(responses[0]).toContain("connection: close");
    expect(responses.map(bodyOf)).toEqual(["frevo"]);
  });

  it("avisa no log a falha no meio do corpo", async () => {
    handle.mockResolvedValue({ status: STATUS_CODE.OK, body: { open: () => Readable.from(failAfterFirstPiece()) } });

    await exchange([requestTo("/falha-no-meio")]);

    expect(logger.at("warn")).toHaveLength(1);
  });

  it("não avisa quando é o cliente que vai embora no meio do corpo, como ao fechar uma aba com SSE", async () => {
    const body = new PassThrough();
    body.write("data: um\n\n");
    handle.mockResolvedValue({ status: STATUS_CODE.OK, body: { open: () => body, discard: () => body.destroy() } });

    await receiveUntilContains({ port, pieces: [requestTo("/eventos")] }, "data: um");
    await vi.waitFor(() => expect(logger.last().message).toContain("no meio da resposta"));

    expect(logger.at("warn")).toEqual([]);
  });

  it("derruba a conexão sem enviar o último chunk quando o stream falha no meio", async () => {
    handle.mockResolvedValue({ status: STATUS_CODE.OK, body: { open: () => Readable.from(failAfterFirstPiece()) } });

    const responses = await exchange([requestTo("/falha-no-meio")]);

    expect(responses.map(bodyOf)).toEqual([`3${CRLF}fre${CRLF}`]);
  });
});

describe("HttpConnection com troca de protocolo", () => {
  it("responde 101 anunciando o protocolo e entrega a conexão a quem a assume", async () => {
    handle.mockResolvedValue(echoSwitch());

    const received = await receiveUntilContains({ port, pieces: [requestTo("/eco"), "olá"] }, "olá");

    expect(received).toMatch(/^HTTP\/1\.1 101 Switching Protocols\r\nconnection: upgrade\r\nupgrade: eco\r\n\r\n/);
  });

  it("entrega também os bytes que chegaram junto com a requisição", async () => {
    handle.mockResolvedValue(echoSwitch());

    expect(await receiveUntilContains({ port, pieces: [requestTo("/eco") + "no mesmo pacote"] }, "no mesmo pacote")).toContain("101");
  });

  it("deixa de interpretar como requisição o que chega depois do 101", async () => {
    handle.mockResolvedValue(echoSwitch());

    await receiveUntilContains({ port, pieces: [requestTo("/eco"), requestTo("/outra")] }, "GET /outra");

    expect(handle).toHaveBeenCalledOnce();
  });

  it("libera a troca, sem entregar a conexão, quando o cliente vai embora antes do 101", async () => {
    const switchToEcho = { ...echoSwitch(), takeOver: vi.fn(), discard: vi.fn() };
    handle.mockImplementation(async () => {
      await delay(SLOW_HANDLER_MS);
      return switchToEcho;
    });

    const client = net.connect(port, LOCALHOST, () => client.end(requestTo("/eco")));
    client.on("error", () => undefined);

    await vi.waitFor(() => expect(switchToEcho.discard).toHaveBeenCalledOnce());
    expect(switchToEcho.takeOver).not.toHaveBeenCalled();
  });
});

describe("HttpConnection com timeouts", () => {
  let timeoutServer: net.Server;
  let timeoutPort: number;

  beforeAll(async () => {
    timeoutServer = createHttpServer(handle, { timeouts: SHORT_TIMEOUTS });
    timeoutPort = await listenOnFreePort(timeoutServer);
  });

  afterAll(async () => {
    await closeServer(timeoutServer);
  });

  it("espera um handler mais lento que o timeout de ociosidade, pois o cliente não está ocioso", async () => {
    handle.mockImplementation(async () => {
      await delay(HANDLER_SLOWER_THAN_IDLE_MS);
      return ok("demorou");
    });

    const responses = await exchangeWith(timeoutPort, [requestTo("/lenta", "close")]);

    expect(responses.map(bodyOf)).toEqual(["demorou"]);
  });

  it("mantém um corpo em stream que fica em silêncio por mais que o timeout de ociosidade", async () => {
    handle.mockResolvedValue({ status: STATUS_CODE.OK, body: { open: () => Readable.from(pauseBetweenPieces()) } });

    const responses = await exchangeWith(timeoutPort, [requestTo("/eventos", "close")]);

    expect(responses.map(bodyOf)).toEqual([`2${CRLF}um${CRLF}4${CRLF}dois${CRLF}0${CRLF}${CRLF}`]);
  });

  it("não derruba por ociosidade a conexão entregue a outro protocolo", async () => {
    handle.mockResolvedValue(echoSwitch());

    const pieces = [requestTo("/eco"), "depois do silêncio"];

    expect(await receiveUntilContains({ port: timeoutPort, pieces, pauseMs: HANDLER_SLOWER_THAN_IDLE_MS }, "depois do silêncio")).toContain("101");
  });

  it("derruba a conexão do cliente que para de ler no meio de um download (slow read)", async () => {
    handle.mockResolvedValue({ status: STATUS_CODE.OK, body: hugeStreamedBody() });
    const serverSideClosed = nextConnectionClosed(timeoutServer);

    const client = net.connect(timeoutPort, LOCALHOST, () => client.write(requestTo("/grande")));
    client.pause();

    await expect(withDeadline(serverSideClosed, STALLED_CONNECTION_DEADLINE_MS)).resolves.toBe("fechada");
    client.destroy();
  });
});

function openEnded(pieces: string[]): HttpResponse {
  return { status: STATUS_CODE.OK, body: { open: () => Readable.from(pieces.map((piece) => Buffer.from(piece))) } };
}

// Como um stream de eventos: o segundo pedaço só vem depois de um silêncio maior que o idleMs de SHORT_TIMEOUTS.
async function* pauseBetweenPieces(): AsyncGenerator<Buffer> {
  yield Buffer.from("um");
  await delay(HANDLER_SLOWER_THAN_IDLE_MS);
  yield Buffer.from("dois");
}

async function* failAfterFirstPiece(): AsyncGenerator<Buffer> {
  yield Buffer.from("fre");
  throw new Error("falha no meio do stream");
}

// Um protocolo de teste: o que o cliente envia depois do 101 volta para ele, inclusive o que já tinha chegado.
function echoSwitch(): ProtocolSwitch {
  return {
    protocol: "eco",
    takeOver: (socket, received) => {
      socket.write(received);
      socket.pipe(socket);
    },
  };
}

function ok(body: string): HttpResponse {
  return { status: STATUS_CODE.OK, body };
}

function answerSlowlyFor(slowTarget: string): (request: HttpRequest) => Promise<HttpResponse> {
  return async (request) => {
    if (request.target === slowTarget) {
      await delay(SLOW_HANDLER_MS);
    }
    return ok(request.target);
  };
}

function requestTo(target: string, connection = "keep-alive"): string {
  return `GET ${target} HTTP/1.1\r\nHost: localhost\r\nConnection: ${connection}\r\n\r\n`;
}

// Envia os pedaços e devolve as respostas recebidas até o servidor fechar.
async function exchange(pieces: string[], pauseMs = 0): Promise<string[]> {
  return splitResponses(await receiveUntilClosed({ port, pieces, pauseMs }));
}

async function exchangeWith(targetPort: number, pieces: string[], pauseMs = 0): Promise<string[]> {
  return splitResponses(await receiveUntilClosed({ port: targetPort, pieces, pauseMs }));
}

// Um relógio que anda a cada leitura: o prazo lê uma vez ao começar e outra ao dizer quanto esperou.
function advancingOnEveryRead(stepMs: number): Clock {
  let now = 0;
  return () => (now += stepMs);
}

// Gera os pedaços sob demanda: o corpo inteiro nunca existe na memória do teste.
function hugeStreamedBody(): HttpResponse["body"] {
  function* chunks(): Generator<Buffer> {
    for (let index = 0; index < HUGE_BODY_CHUNK_COUNT; index++) {
      yield Buffer.alloc(HUGE_BODY_CHUNK_BYTES);
    }
  }
  return { length: HUGE_BODY_CHUNK_BYTES * HUGE_BODY_CHUNK_COUNT, open: () => Readable.from(chunks()) };
}

function nextConnectionClosed(target: net.Server): Promise<string> {
  return new Promise((resolve) => {
    target.once("connection", (socket) => socket.once("close", () => resolve("fechada")));
  });
}

async function withDeadline(promise: Promise<string>, deadlineMs: number): Promise<string> {
  return Promise.race([promise, delay(deadlineMs, "continua aberta")]);
}
