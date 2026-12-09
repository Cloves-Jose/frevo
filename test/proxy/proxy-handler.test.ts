import type net from "node:net";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { ConnectionInfo } from "../../src/http/handler.js";
import type { HttpRequest } from "../../src/http/request.js";
import type { HttpResponse } from "../../src/http/response.js";
import { STATUS_CODE } from "../../src/http/status.js";
import { createLoadBalancer, type LoadBalancer } from "../../src/proxy/load-balancer.js";
import { KEEP_PATH, type PathRewrite } from "../../src/proxy/path-rewrite.js";
import { createProxyHandler, type ProxySettings } from "../../src/proxy/proxy-handler.js";
import { createHttpServer } from "../../src/server.js";
import { serializeChunkedBody } from "../support/chunked.js";
import {
  findUnusedPort,
  neverReply,
  replyWith,
  replyWithoutClosing,
  resetConnection,
  startFakeBackend,
  type BackendBehavior,
  type FakeBackend,
} from "../support/fake-backend.js";
import { buildRequest, HOST, rawRequest } from "../support/http-request.js";
import { bodyOf, rawResponse, statusOf } from "../support/http-response.js";
import { stripperOf } from "../support/path-rewrite.js";
import { converse, sendRaw } from "../support/tcp-client.js";
import { closeServer, listenOnFreePort, LOCALHOST, silenceServerLogs } from "../support/tcp-server.js";

// Curto para que o teste de timeout não espere os 30 s de produção.
const SHORT_BACKEND_TIMEOUT_MS = 100;
const GET_FROM_BROWSER = buildRequest({ headers: { host: "localhost:8080" } });
// 192.0.2.0/24 é reservado para documentação e testes (RFC 5737).
const BROWSER: ConnectionInfo = { remoteAddress: "192.0.2.10" };
const CREATED = rawResponse(["HTTP/1.1 201 Created", "Content-Length: 2"], "ok");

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
  describe("ao encaminhar a requisição", () => {
    it("envia ao backend o método, o alvo e o corpo", async () => {
      const request = buildRequest({ method: "POST", target: "/api/itens?pagina=2", body: "{}", headers: { host: "localhost:8080" } });

      await proxyTo(replyWith(CREATED), request);

      expect(receivedByBackend()).toMatchObject({ method: "POST", target: "/api/itens?pagina=2", body: Buffer.from("{}") });
    });

    it("envia os cabeçalhos de ponta a ponta, sem os da conexão com o cliente", async () => {
      const headers = { host: "localhost:8080", accept: "text/html", connection: "keep-alive, x-salto", "x-salto": "1" };

      await proxyTo(replyWith(CREATED), buildRequest({ headers }));

      expect([...receivedByBackend().headers.keys()].sort()).toEqual([
        "accept",
        "connection",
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
    it("mantém o status, a reason phrase e o corpo do backend", async () => {
      expect(await proxyTo(replyWith(CREATED))).toMatchObject({ status: 201, reason: "Created", body: Buffer.from("ok") });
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

      expect([...headersOf(await proxyTo(replyWith(response))).keys()]).toEqual(["content-length"]);
    });

    it("entrega o corpo chunked já decodificado", async () => {
      const chunked = rawResponse(["HTTP/1.1 200 OK", "Transfer-Encoding: chunked"], serializeChunkedBody(["fre", "vo"]));

      expect((await proxyTo(replyWith(chunked))).body).toEqual(Buffer.from("frevo"));
    });

    it("não espera o backend fechar a conexão quando a resposta já chegou inteira", async () => {
      expect((await proxyTo(replyWithoutClosing(CREATED))).status).toBe(201);
    });
  });

  describe("quando o backend falha", () => {
    it("responde 502 explicando que o backend recusou a conexão", async () => {
      const handle = createProxyHandler(settingsFor(await findUnusedPort()));
      const response = await handle(GET_FROM_BROWSER, BROWSER);

      expect(response.status).toBe(STATUS_CODE.BAD_GATEWAY);
      expect(String(response.body)).toContain("recusou a conexão");
    });

    it("responde 504 quando o backend não responde dentro do prazo", async () => {
      expect((await proxyTo(neverReply)).status).toBe(STATUS_CODE.GATEWAY_TIMEOUT);
    });

    it.each([
      { scenario: "uma resposta que não é HTTP", behave: replyWith(Buffer.from("lixo\r\n\r\n")) },
      { scenario: "uma resposta cortada pelo fechamento", behave: replyWith(rawResponse(["HTTP/1.1 200 OK", "Content-Length: 10"], "curto")) },
      { scenario: "uma conexão derrubada", behave: resetConnection },
    ])("responde 502 para $scenario", async ({ behave }) => {
      expect((await proxyTo(behave)).status).toBe(STATUS_CODE.BAD_GATEWAY);
    });

    it("explica por que a resposta do backend não pôde ser lida", async () => {
      const truncated = replyWith(rawResponse(["HTTP/1.1 200 OK", "Content-Length: 10"], "curto"));

      expect(String((await proxyTo(truncated)).body)).toBe(
        `O backend em ${LOCALHOST}:${backend?.port} enviou uma resposta que o frevo não conseguiu ler. O servidor fechou a conexão antes de terminar a resposta
`,
      );
    });
  });
});

describe("createProxyHandler e o balanceador", () => {
  it("devolve o backend ao balanceador depois da resposta", async () => {
    backend = await startFakeBackend(replyWith(CREATED));
    const release = vi.fn();

    await createProxyHandler(settingsWith(lendingOnce(backend.port, release)))(GET_FROM_BROWSER, BROWSER);

    expect(release).toHaveBeenCalledOnce();
  });

  it("com least-connections, desvia do backend que ainda não respondeu", async () => {
    backend = await startFakeBackend(neverReply);
    secondBackend = await startFakeBackend(replyWith(CREATED));
    const balancer = createLoadBalancer("least-connections", [{ host: LOCALHOST, port: backend.port }, { host: LOCALHOST, port: secondBackend.port }]);
    const handle = createProxyHandler(settingsWith(balancer));

    const stuck = handle(GET_FROM_BROWSER, BROWSER);
    await handle(GET_FROM_BROWSER, BROWSER);
    await handle(GET_FROM_BROWSER, BROWSER);
    await stuck;

    expect([backend.received.length, secondBackend.received.length]).toEqual([1, 2]);
  });

  it("devolve o backend ao balanceador também quando responde 502", async () => {
    const release = vi.fn();

    await createProxyHandler(settingsWith(lendingOnce(await findUnusedPort(), release)))(GET_FROM_BROWSER, BROWSER);

    expect(release).toHaveBeenCalledOnce();
  });
});

describe("frevo como reverse proxy", () => {
  it("entrega ao cliente a resposta do backend, com o enquadramento refeito para a conexão dele", async () => {
    const chunked = rawResponse(["HTTP/1.1 200 OK", "Content-Type: text/html", "Transfer-Encoding: chunked"], serializeChunkedBody(["<p>", "frevo</p>"]));
    backend = await startFakeBackend(replyWith(chunked));
    const proxy = createHttpServer(createProxyHandler(settingsFor(backend.port)));

    const response = await sendThrough(proxy, rawRequest(["GET / HTTP/1.1", HOST, "Connection: close"]));

    expect(statusOf(response)).toBe("200");
    expect(response).toContain("content-type: text/html");
    expect(response).toContain("content-length: 12");
    expect(bodyOf(response)).toBe("<p>frevo</p>");
  });

  it("conta ao backend o endereço de onde veio a conexão TCP do cliente", async () => {
    backend = await startFakeBackend(replyWith(CREATED));
    const proxy = createHttpServer(createProxyHandler(settingsFor(backend.port)));

    await sendThrough(proxy, rawRequest(["GET / HTTP/1.1", HOST, "Connection: close"]));

    expect(receivedByBackend().headers.get("x-forwarded-for")).toBe(LOCALHOST);
  });

  it("distribui as requisições entre os backends em rodízio", async () => {
    backend = await startFakeBackend(replyWith(CREATED));
    secondBackend = await startFakeBackend(replyWith(CREATED));
    const balancer = createLoadBalancer("round-robin", [{ host: LOCALHOST, port: backend.port }, { host: LOCALHOST, port: secondBackend.port }]);
    const proxy = createHttpServer(createProxyHandler(settingsWith(balancer)));

    await sendAllThrough(proxy, Array.from({ length: 3 }, () => rawRequest(["GET / HTTP/1.1", HOST])));

    expect([backend.received.length, secondBackend.received.length]).toEqual([2, 1]);
  });

  it("entrega ao backend o caminho sem o prefixo removido", async () => {
    backend = await startFakeBackend(replyWith(CREATED));
    const proxy = createHttpServer(createProxyHandler(settingsFor(backend.port, stripperOf("/api"))));

    await sendThrough(proxy, rawRequest(["GET /api/users?page=2 HTTP/1.1", HOST, "Connection: close"]));

    expect(receivedByBackend()).toMatchObject({ target: "/users?page=2" });
  });
});

async function proxyTo(behave: BackendBehavior, request: HttpRequest = GET_FROM_BROWSER): Promise<HttpResponse> {
  backend = await startFakeBackend(behave);
  const handle = createProxyHandler(settingsFor(backend.port));

  return handle(request, BROWSER);
}

function settingsFor(port: number, rewritePath: PathRewrite = KEEP_PATH): ProxySettings {
  return settingsWith(createLoadBalancer("round-robin", [{ host: LOCALHOST, port }]), rewritePath);
}

function settingsWith(balancer: LoadBalancer, rewritePath: PathRewrite = KEEP_PATH): ProxySettings {
  return { balancer, timeoutMs: SHORT_BACKEND_TIMEOUT_MS, rewritePath };
}

// Um balanceador que empresta sempre o mesmo backend e avisa o teste quando ele é devolvido.
function lendingOnce(port: number, release: () => void): LoadBalancer {
  return { acquire: () => ({ backend: { host: LOCALHOST, port }, release }) };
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