import net from "node:net";
import { setImmediate as nextTurn } from "node:timers/promises";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { ConnectionInfo } from "../../src/http/handler.js";
import type { HttpRequest } from "../../src/http/request.js";
import { discardBody, type HttpResponse } from "../../src/http/response.js";
import { STATUS_CODE } from "../../src/http/status.js";
import type { BackendAddress } from "../../src/proxy/backend-address.js";
import { BackendHealth } from "../../src/proxy/backend-health.js";
import { InFlightRequests } from "../../src/proxy/in-flight-requests.js";
import { createConnectionPool } from "../../src/proxy/connection-pool.js";
import { createLoadBalancer } from "../../src/proxy/load-balancer.js";
import { KEEP_PATH } from "../../src/proxy/path-rewrite.js";
import { createProxyHandler, type ProxySettings } from "../../src/proxy/proxy-handler.js";
import { createHttpServer } from "../../src/server.js";
import { decodeChunkedBody, serializeChunkedBody } from "../support/chunked.js";
import {
  EVENT_STREAM_HEAD,
  findUnusedPort,
  FIRST_EVENT,
  LONG_PAUSE_MS,
  neverReply,
  replyInPieces,
  replyWith,
  replyWithoutClosing,
  resetConnection,
  SECOND_EVENT,
  startFakeBackend,
  type BackendBehavior,
  type FakeBackend,
} from "../support/fake-backend.js";
import { expectingHttpResponses, type HttpOnlyHandler } from "../support/handler-response.js";
import { buildRequest, HOST, rawRequest } from "../support/http-request.js";
import { TEST_LOCALE } from "../support/language.js";
import { LogBook } from "../support/log-book.js";
import { bodyOf, rawResponse, statusOf } from "../support/http-response.js";
import { expectComplete } from "../support/parse-result.js";
import { stripperOf } from "../support/path-rewrite.js";
import { lendingOnce, settingsAcross, settingsFor, settingsWith } from "../support/proxy-settings.js";
import { expectOpenEndedBody, expectStreamedBody, readBodyStream } from "../support/response-body.js";
import { converse, receiveUntilClosed, receiveUntilContains, sendRaw } from "../support/tcp-client.js";
import { closeServer, listenOnFreePort, LOCALHOST, silenceServerLogs } from "../support/tcp-server.js";
import { refusedBecause } from "../support/backend-outage.js";
import { availableIn, wholePoolOf } from "../support/backend-pool.js";

// Dentro do prazo de resposta de SHORT_TIMEOUTS, mas depois de o cliente ter ido embora.
const HEAD_DELAY_MS = 50;
const GET_FROM_BROWSER = buildRequest({ headers: { host: "localhost:8080" } });
// 192.0.2.0/24 é reservado para documentação e testes (RFC 5737).
const BROWSER: ConnectionInfo = { remoteAddress: "192.0.2.10" };
// 192.0.2.0/24 é reservado para documentação (RFC 5737) e não é roteado: o SYN fica sem resposta, como num host fora da
// rede. Numa máquina sem rota padrão, a conexão falha na hora; nos dois casos, o backend é inalcançável.
const UNROUTABLE_BACKEND: BackendAddress = { host: "192.0.2.1", port: 80 };
const CREATED = rawResponse(["HTTP/1.1 201 Created", "Content-Length: 2"], "ok");
const EVENT_REQUEST = rawRequest(["GET /eventos HTTP/1.1", HOST]).toString();
const CUT_HEAD = Buffer.from("HTTP/1.1 200 OK\r\nContent-");

let backend: FakeBackend | undefined;
let secondBackend: FakeBackend | undefined;

beforeAll(() => {
  silenceServerLogs();
});

afterEach(async () => {
  await backend?.close();
  await secondBackend?.close();
  backend = undefined;
  secondBackend = undefined;
});

describe("createProxyHandler", () => {
  describe("com respostas provisórias (1xx) do backend", () => {
    const EARLY_HINTS = rawResponse(["HTTP/1.1 103 Early Hints", "Link: </app.css>; rel=preload", "Connection: x-salto", "X-Salto: 1"]);

    it("repassa o 103 ao cliente antes da resposta final, só com os campos de ponta a ponta", async () => {
      const received = await answerThroughProxy(Buffer.concat([EARLY_HINTS, CREATED]));

      expect(received.startsWith("HTTP/1.1 103 Early Hints\r\nlink: </app.css>; rel=preload\r\n\r\nHTTP/1.1 201 Created")).toBe(true);
    });

    it("não repassa o 100, que responde a um Expect que o backend não recebeu", async () => {
      const received = await answerThroughProxy(Buffer.concat([rawResponse(["HTTP/1.1 100 Continue"]), CREATED]));

      expect(received.startsWith("HTTP/1.1 201 Created")).toBe(true);
    });

    it("não repassa o 103 a um cliente HTTP/1.0", async () => {
      const received = await answerThroughProxy(Buffer.concat([EARLY_HINTS, CREATED]), "GET / HTTP/1.0\r\n\r\n");

      expect(received.startsWith("HTTP/1.1 201 Created")).toBe(true);
    });

    async function answerThroughProxy(reply: Buffer, request = `GET / HTTP/1.1\r\n${HOST}\r\nConnection: close\r\n\r\n`): Promise<string> {
      backend = await startFakeBackend(replyWith(reply));
      const proxy = createHttpServer(createProxyHandler(settingsFor(backend.port)));
      const port = await listenOnFreePort(proxy);
      return receiveUntilClosed({ port, pieces: [request] }).finally(() => closeServer(proxy));
    }
  });

  describe("ao encaminhar a requisição", () => {
    it("envia ao backend o método, o alvo e o corpo", async () => {
      const request = buildRequest({ method: "POST", target: "/api/itens?pagina=2", body: "{}", headers: { host: "localhost:8080" } });

      await proxyTo(replyWith(CREATED), request);

      expect(receivedByBackend()).toMatchObject({ method: "POST", target: "/api/itens?pagina=2", body: Buffer.from("{}") });
    });

    it.each(["/caf%e9", "/%zz", "/a%2Fb/%25"])("envia o alvo %s como chegou, sem decodificá-lo", async (target) => {
      backend = await startFakeBackend(replyWith(CREATED));
      const proxy = createHttpServer(createProxyHandler(settingsFor(backend.port)));
      const port = await listenOnFreePort(proxy);
      await sendRaw(port, rawRequest([`GET ${target} HTTP/1.1`, HOST])).finally(() => closeServer(proxy));

      expect(backend.received.map((request) => request.target)).toEqual([target]);
    });

    it("envia os cabeçalhos de ponta a ponta, sem os da conexão com o cliente", async () => {
      const headers = { host: "localhost:8080", accept: "text/html", connection: "keep-alive, x-salto", "x-salto": "1" };

      await proxyTo(replyWith(CREATED), buildRequest({ headers }));

      expect([...receivedByBackend().headers.keys()].sort()).toEqual([
        "accept",
        "host",
        "x-forwarded-for",
        "x-forwarded-host",
        "x-forwarded-proto",
      ]);
    });

    it("conta ao backend quem é o cliente e por onde ele chegou", async () => {
      await proxyTo(replyWith(CREATED));

      expect(Object.fromEntries(receivedByBackend().headers)).toMatchObject({
        "x-forwarded-for": "192.0.2.10",
        "x-forwarded-proto": "http",
        "x-forwarded-host": "localhost:8080",
      });
    });
  });

  describe("ao repassar a resposta", () => {
    it("mantém o status e a reason phrase do backend", async () => {
      expect(await proxyTo(replyWith(CREATED))).toMatchObject({ status: 201, reason: "Created" });
    });

    it("repassa o corpo com o tamanho anunciado pelo backend", async () => {
      const body = (await proxyTo(replyWith(CREATED))).body;

      expect(expectStreamedBody(body)).toHaveLength(2);
      expect((await readBodyStream(body)).toString()).toBe("ok");
    });

    it("mantém o Content-Length na resposta a HEAD, que descreve o corpo do GET", async () => {
      const head = buildRequest({ method: "HEAD", headers: { host: "localhost:8080" } });

      const response = await proxyTo(replyWith(rawResponse(["HTTP/1.1 200 OK", "Content-Length: 5"])), head);

      expect(expectStreamedBody(response.body)).toHaveLength(5);
    });

    it("repassa um status que o frevo não conhece", async () => {
      const teapot = rawResponse(["HTTP/1.1 418 I'm a teapot", "Content-Length: 0"]);

      expect(await proxyTo(replyWith(teapot))).toMatchObject({ status: 418, reason: "I'm a teapot" });
    });

    it("mantém cada Set-Cookie numa linha própria", async () => {
      const cookies = rawResponse(["HTTP/1.1 200 OK", "Set-Cookie: a=1; Expires=Wed, 09 Jun 2027 10:18:14 GMT", "Set-Cookie: b=2", "Content-Length: 0"]);

      expect(headersOf(await proxyTo(replyWith(cookies))).get("set-cookie")).toEqual(["a=1; Expires=Wed, 09 Jun 2027 10:18:14 GMT", "b=2"]);
    });

    it("não repassa os campos da conexão com o backend", async () => {
      const response = rawResponse(["HTTP/1.1 200 OK", "Connection: keep-alive", "Keep-Alive: timeout=5", "Content-Length: 0"]);

      expect([...headersOf(await proxyTo(replyWith(response))).keys()]).toEqual(["content-length", "proxy-status"]);
    });

    it("entrega o corpo chunked já decodificado, sem tamanho anunciado", async () => {
      const chunked = rawResponse(["HTTP/1.1 200 OK", "Transfer-Encoding: chunked"], serializeChunkedBody(["fre", "vo"]));

      const body = (await proxyTo(replyWith(chunked))).body;

      expect((await readBodyStream(expectOpenEndedBody(body))).toString()).toBe("frevo");
    });

    it("fecha a conexão com o backend quando o corpo é descartado", async () => {
      const backendClosed = Promise.withResolvers<void>();
      const behave: BackendBehavior = (socket) => {
        socket.write(EVENT_STREAM_HEAD);
        socket.on("close", () => backendClosed.resolve());
      };

      discardBody((await proxyTo(behave)).body);

      await expect(backendClosed.promise).resolves.toBeUndefined();
    });
  });

  describe("quando o backend falha", () => {
    it("responde 504 quando o backend não responde dentro do prazo", async () => {
      expect((await proxyTo(neverReply)).status).toBe(STATUS_CODE.GATEWAY_TIMEOUT);
    });

    it.each([
      { scenario: "uma resposta que não é HTTP", behave: replyWith(Buffer.from("lixo\r\n\r\n")) },
      { scenario: "uma cabeça cortada pelo fechamento", behave: replyWith(CUT_HEAD) },
      { scenario: "uma conexão derrubada", behave: resetConnection },
    ])("responde 502 para $scenario", async ({ behave }) => {
      expect((await proxyTo(behave)).status).toBe(STATUS_CODE.BAD_GATEWAY);
    });

    it("explica por que a resposta do backend não pôde ser lida", async () => {
      expect(String((await proxyTo(replyWith(Buffer.from("lixo\r\n\r\n")))).body)).toBe(
        `O backend em ${LOCALHOST}:${backend?.port} enviou uma resposta que o frevo não conseguiu ler. Status line malformatada: "lixo"\n`,
      );
    });
  });
});

describe("createProxyHandler e o Proxy-Status", () => {
  it("diz que o status de uma resposta repassada veio do backend, e de qual", async () => {
    const response = await proxyTo(replyWith(rawResponse(["HTTP/1.1 502 Bad Gateway", "Content-Length: 0"])));

    expect(headersOf(response).get("proxy-status")).toBe(`frevo; received-status=502; next-hop="${LOCALHOST}:${backend?.port}"`);
  });

  it("preserva o Proxy-Status de um proxy entre o frevo e o backend", async () => {
    const response = await proxyTo(replyWith(rawResponse(["HTTP/1.1 200 OK", "Proxy-Status: cache; fwd=miss", "Content-Length: 0"])));

    expect(headersOf(response).get("proxy-status")).toEqual(["cache; fwd=miss", `frevo; received-status=200; next-hop="${LOCALHOST}:${backend?.port}"`]);
  });

  it.each([
    { scenario: "uma conexão derrubada", behave: resetConnection, error: "connection_terminated" },
    { scenario: "uma resposta cortada", behave: replyWith(CUT_HEAD), error: "http_response_incomplete" },
    { scenario: "uma resposta que não é HTTP", behave: replyWith(Buffer.from("lixo\r\n\r\n")), error: "http_protocol_error" },
    { scenario: "uma cabeça acima de 16 KiB", behave: replyWith(rawResponse(["HTTP/1.1 200 OK", `X-Grande: ${"a".repeat(17 * 1024)}`])), error: "http_response_header_section_size" },
    { scenario: "um backend que não responde a tempo", behave: neverReply, error: "http_response_timeout" },
  ])("identifica $scenario como $error, no backend que falhou", async ({ behave, error }) => {
    const response = await proxyTo(behave);

    expect(headersOf(response).get("proxy-status")).toBe(`frevo; error=${error}; next-hop="${LOCALHOST}:${backend?.port}"`);
  });

  it("no 503, conta o motivo da falha que tirou o último backend do rodízio", async () => {
    const port = await findUnusedPort();

    const response = await proxyHandler(settingsFor(port))(GET_FROM_BROWSER, BROWSER);

    expect(headersOf(response).get("proxy-status")).toBe(`frevo; error=connection_refused; next-hop="${LOCALHOST}:${port}"`);
  });

  it("no 503 sem nenhuma tentativa, diz só que não há backend disponível", async () => {
    const settings = settingsFor(await findUnusedPort());
    settings.health.listAll().forEach((address) => settings.health.markDown(address, refusedBecause("O backend caiu")));

    const response = await proxyHandler(settings)(GET_FROM_BROWSER, BROWSER);

    expect(headersOf(response).get("proxy-status")).toBe("frevo; error=destination_unavailable");
  });
});

describe("createProxyHandler e os prazos", () => {
  it("não espera o prazo de resposta por uma conexão que não abre", async () => {
    const health = new BackendHealth([UNROUTABLE_BACKEND]);
    const timeouts = { connectMs: 100, responseMs: 60_000 };
    const handle = proxyHandler({ balancer: createLoadBalancer("round-robin", wholePoolOf(health), new InFlightRequests()), health, connections: createConnectionPool(health), timeouts, rewritePath: KEEP_PATH, logger: new LogBook(), locale: TEST_LOCALE });

    expect((await handle(GET_FROM_BROWSER, BROWSER)).status).toBe(STATUS_CODE.SERVICE_UNAVAILABLE);
    expect(availableIn(health)).toEqual([]);
  });

  it("conta o prazo de resposta a partir da conexão aberta, e não o de conexão", async () => {
    backend = await startFakeBackend(neverReply);
    const health = new BackendHealth([{ host: LOCALHOST, port: backend.port }]);
    const timeouts = { connectMs: 20, responseMs: 300 };
    const handle = proxyHandler({ balancer: createLoadBalancer("round-robin", wholePoolOf(health), new InFlightRequests()), health, connections: createConnectionPool(health), timeouts, rewritePath: KEEP_PATH, logger: new LogBook(), locale: TEST_LOCALE });
    const startedAt = performance.now();

    expect((await handle(GET_FROM_BROWSER, BROWSER)).status).toBe(STATUS_CODE.GATEWAY_TIMEOUT);
    expect(performance.now() - startedAt).toBeGreaterThanOrEqual(250);
  });
});

describe("createProxyHandler quando um backend não aceita a conexão", () => {
  it("responde 503 explicando que o backend recusou a conexão", async () => {
    const response = await proxyHandler(settingsFor(await findUnusedPort()))(GET_FROM_BROWSER, BROWSER);

    expect(response.status).toBe(STATUS_CODE.SERVICE_UNAVAILABLE);
    expect(String(response.body)).toMatch(/^Nenhum backend está disponível.*\n- O backend em .+ recusou a conexão/);
  });

  it("loga a explicação do erro do proxy com o requestId da requisição", async () => {
    const logger = new LogBook();
    const request = buildRequest({ headers: { host: "localhost:8080", "x-request-id": "pedido-42" } });

    await proxyHandler({ ...settingsFor(await findUnusedPort()), logger })(request, BROWSER);

    expect(logger.at("warn").at(-1)).toMatchObject({
      message: expect.stringMatching(/^Resposta 503 do proxy: Nenhum backend está disponível/),
      fields: { requestId: "pedido-42", status: 503, error: "connection_refused", backend: expect.stringContaining(`${LOCALHOST}:`) },
    });
  });

  it("repete a requisição no próximo backend de pé", async () => {
    backend = await startFakeBackend(replyWith(CREATED));

    const response = await proxyHandler(settingsAcross("round-robin", [await findUnusedPort(), backend.port]))(GET_FROM_BROWSER, BROWSER);

    expect(response.status).toBe(201);
    expect(backend.received).toHaveLength(1);
  });

  it("tira do rodízio o backend que recusou a conexão", async () => {
    backend = await startFakeBackend(replyWith(CREATED));
    const settings = settingsAcross("round-robin", [await findUnusedPort(), backend.port]);

    await proxyHandler(settings)(GET_FROM_BROWSER, BROWSER);

    expect(availableIn(settings.health)).toEqual([{ host: LOCALHOST, port: backend.port }]);
  });

  it("não repete a requisição num backend que já aceitou a conexão", async () => {
    backend = await startFakeBackend(resetConnection);
    secondBackend = await startFakeBackend(replyWith(CREATED));

    const response = await proxyHandler(settingsAcross("round-robin", [backend.port, secondBackend.port]))(GET_FROM_BROWSER, BROWSER);

    expect(response.status).toBe(STATUS_CODE.BAD_GATEWAY);
    expect(secondBackend.received).toHaveLength(0);
  });

  it("responde 503 sem tentar quando nenhum backend está de pé", async () => {
    backend = await startFakeBackend(replyWith(CREATED));
    const settings = settingsFor(backend.port);
    settings.health.listAll().forEach((address) => settings.health.markDown(address, refusedBecause("O backend caiu")));

    expect((await proxyHandler(settings)(GET_FROM_BROWSER, BROWSER)).status).toBe(STATUS_CODE.SERVICE_UNAVAILABLE);
    expect(backend.received).toHaveLength(0);
  });
});

describe("createProxyHandler e o balanceador", () => {
  it("só devolve o backend ao balanceador quando o corpo da resposta termina de passar", async () => {
    backend = await startFakeBackend(replyWith(CREATED));
    const release = vi.fn();

    const response = await proxyHandler(settingsWith(lendingOnce(backend.port, release)))(GET_FROM_BROWSER, BROWSER);
    expect(release).not.toHaveBeenCalled();

    await readBodyStream(response.body);
    await nextTurn();
    expect(release).toHaveBeenCalledOnce();
  });

  it("com least-connections, desvia do backend que ainda não respondeu", async () => {
    backend = await startFakeBackend(neverReply);
    secondBackend = await startFakeBackend(replyWithoutClosing(CREATED));
    const handle = proxyHandler(settingsAcross("least-connections", [backend.port, secondBackend.port]));

    const stuck = handle(GET_FROM_BROWSER, BROWSER);
    await readBodyStream((await handle(GET_FROM_BROWSER, BROWSER)).body);
    await nextTurn();
    await readBodyStream((await handle(GET_FROM_BROWSER, BROWSER)).body);
    await stuck;

    expect([backend.received.length, secondBackend.received.length]).toEqual([1, 2]);
  });

  it("devolve o backend ao balanceador também quando responde 502", async () => {
    backend = await startFakeBackend(resetConnection);
    const release = vi.fn();

    await proxyHandler(settingsWith(lendingOnce(backend.port, release)))(GET_FROM_BROWSER, BROWSER);

    expect(release).toHaveBeenCalledOnce();
  });
});

describe("frevo como reverse proxy", () => {
  it("entrega ao cliente a resposta do backend, com o enquadramento refeito para a conexão dele", async () => {
    const chunked = rawResponse(["HTTP/1.1 200 OK", "Content-Type: text/html", "Transfer-Encoding: chunked"], serializeChunkedBody(["<p>", "frevo</p>"]));
    backend = await startFakeBackend(replyWith(chunked));
    const proxy = createHttpServer(proxyHandler(settingsFor(backend.port)));

    const response = await receiveThrough(proxy, rawRequest(["GET / HTTP/1.1", HOST, "Connection: close"]));

    expect(statusOf(response)).toBe("200");
    expect(response).toContain("content-type: text/html");
    expect(response).toContain("transfer-encoding: chunked");
    expect(decodeChunkedText(bodyOf(response))).toBe("<p>frevo</p>");
  });

  it("entrega ao cliente o primeiro evento antes de o backend terminar o stream", async () => {
    backend = await startFakeBackend(replyInPieces([FIRST_EVENT, SECOND_EVENT], LONG_PAUSE_MS));
    const proxy = createHttpServer(proxyHandler(settingsFor(backend.port)));
    const port = await listenOnFreePort(proxy);

    try {
      expect(await receiveUntilContains({ port, pieces: [EVENT_REQUEST] }, "data: um")).toContain("text/event-stream");
    } finally {
      await closeServer(proxy);
    }
  });

  it("fecha a conexão com o backend quando o cliente vai embora no meio do stream", async () => {
    const backendClosed = Promise.withResolvers<void>();
    backend = await startFakeBackend((socket) => {
      socket.write(FIRST_EVENT);
      socket.on("close", () => backendClosed.resolve());
    });
    const proxy = createHttpServer(proxyHandler(settingsFor(backend.port)));
    const port = await listenOnFreePort(proxy);

    try {
      await receiveUntilContains({ port, pieces: [EVENT_REQUEST] }, "data: um");
      await expect(backendClosed.promise).resolves.toBeUndefined();
    } finally {
      await closeServer(proxy);
    }
  });

  it("fecha a conexão com o backend quando o cliente vai embora antes de a resposta começar", async () => {
    const backendClosed = Promise.withResolvers<void>();
    backend = await startFakeBackend((socket) => {
      setTimeout(() => socket.write(FIRST_EVENT), HEAD_DELAY_MS);
      socket.on("close", () => backendClosed.resolve());
    });
    const proxy = createHttpServer(proxyHandler(settingsFor(backend.port)));
    const port = await listenOnFreePort(proxy);

    try {
      const client = net.connect(port, LOCALHOST, () => client.end(rawRequest(["GET /eventos HTTP/1.1", HOST])));
      client.on("error", () => undefined);
      await expect(backendClosed.promise).resolves.toBeUndefined();
    } finally {
      await closeServer(proxy);
    }
  });

  it("derruba a conexão do cliente quando o backend cai no meio do corpo", async () => {
    backend = await startFakeBackend(replyWith(rawResponse(["HTTP/1.1 200 OK", "Content-Length: 10"], "curto")));
    const proxy = createHttpServer(proxyHandler(settingsFor(backend.port)));

    const response = await receiveThrough(proxy, rawRequest(["GET / HTTP/1.1", HOST]));

    expect(statusOf(response)).toBe("200");
    expect(bodyOf(response)).toBe("curto");
  });

  it("conta ao backend o endereço de onde veio a conexão TCP do cliente", async () => {
    backend = await startFakeBackend(replyWith(CREATED));
    const proxy = createHttpServer(proxyHandler(settingsFor(backend.port)));

    await sendThrough(proxy, rawRequest(["GET / HTTP/1.1", HOST, "Connection: close"]));

    expect(receivedByBackend().headers.get("x-forwarded-for")).toBe(LOCALHOST);
  });

  it("distribui as requisições entre os backends em rodízio", async () => {
    backend = await startFakeBackend(replyWithoutClosing(CREATED));
    secondBackend = await startFakeBackend(replyWithoutClosing(CREATED));
    const proxy = createHttpServer(proxyHandler(settingsAcross("round-robin", [backend.port, secondBackend.port])));

    await sendAllThrough(proxy, Array.from({ length: 3 }, () => rawRequest(["GET / HTTP/1.1", HOST])));

    expect([backend.received.length, secondBackend.received.length]).toEqual([2, 1]);
  });

  it("entrega ao backend o caminho sem o prefixo removido", async () => {
    backend = await startFakeBackend(replyWith(CREATED));
    const proxy = createHttpServer(proxyHandler(settingsFor(backend.port, stripperOf("/api"))));

    await sendThrough(proxy, rawRequest(["GET /api/users?page=2 HTTP/1.1", HOST, "Connection: close"]));

    expect(receivedByBackend()).toMatchObject({ target: "/users?page=2" });
  });
});

// O proxy visto pelos testes que só esperam respostas HTTP.
function proxyHandler(settings: ProxySettings): HttpOnlyHandler {
  return expectingHttpResponses(createProxyHandler(settings));
}

async function proxyTo(behave: BackendBehavior, request: HttpRequest = GET_FROM_BROWSER): Promise<HttpResponse> {
  backend = await startFakeBackend(behave);
  const handle = proxyHandler(settingsFor(backend.port));

  return handle(request, BROWSER);
}

function receivedByBackend(): HttpRequest {
  const request = backend?.received[0];
  if (request === undefined) {
    throw new Error("O backend não recebeu nenhuma requisição");
  }
  return request;
}

function headersOf(response: HttpResponse): ReadonlyMap<string, unknown> {
  return response.headers ?? new Map();
}

function decodeChunkedText(raw: string): string {
  return expectComplete(decodeChunkedBody(Buffer.from(raw))).value.toString();
}

// Sem enquadrar a resposta: guarda tudo até a conexão fechar, para respostas em chunks ou interrompidas.
async function receiveThrough(proxy: net.Server, raw: Buffer): Promise<string> {
  const port = await listenOnFreePort(proxy);
  try {
    return await receiveUntilClosed({ port, pieces: [raw.toString()] });
  } finally {
    await closeServer(proxy);
  }
}

async function sendThrough(proxy: net.Server, raw: Buffer): Promise<string> {
  const port = await listenOnFreePort(proxy);
  try {
    return await sendRaw(port, raw);
  } finally {
    await closeServer(proxy);
  }
}

// Várias requisições na mesma conexão: o converse espera uma resposta para cada uma antes de fechar.
async function sendAllThrough(proxy: net.Server, requests: Buffer[]): Promise<void> {
  const port = await listenOnFreePort(proxy);
  try {
    await converse({ port, pieces: [Buffer.concat(requests).toString()], expectedResponses: requests.length });
  } finally {
    await closeServer(proxy);
  }
}