import type net from "node:net";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { ConnectionInfo } from "../../src/http/handler.js";
import type { HttpRequest } from "../../src/http/request.js";
import type { HttpResponse } from "../../src/http/response.js";
import { STATUS_CODE } from "../../src/http/status.js";
import type { BackendAddress, BackendList } from "../../src/proxy/backend-address.js";
import type { BackendTimeouts } from "../../src/proxy/backend-exchange.js";
import { BackendHealth } from "../../src/proxy/backend-health.js";
import { createLoadBalancer, type BalancingStrategy, type LoadBalancer } from "../../src/proxy/load-balancer.js";
import type { NonEmptyArray } from "../../src/shared/non-empty-array.js";
import { succeed } from "../../src/shared/result.js";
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

// Curtos para que os testes de timeout não esperem os 5 s e os 30 s de produção.
const SHORT_TIMEOUTS: BackendTimeouts = { connectMs: 100, responseMs: 100 };
const GET_FROM_BROWSER = buildRequest({ headers: { host: "localhost:8080" } });
// 192.0.2.0/24 é reservado para documentação e testes (RFC 5737).
const BROWSER: ConnectionInfo = { remoteAddress: "192.0.2.10" };
// Só para preencher a saúde nos testes com um balanceador próprio: nenhuma conexão é aberta com ele.
const UNUSED_BACKEND: BackendAddress = { host: LOCALHOST, port: 1 };
// 192.0.2.0/24 é reservado para documentação (RFC 5737) e não é roteado: o SYN fica sem resposta, como num host fora da
// rede. Numa máquina sem rota padrão, a conexão falha na hora; nos dois casos, o backend é inalcançável.
const UNROUTABLE_BACKEND: BackendAddress = { host: "192.0.2.1", port: 80 };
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

      expect([...headersOf(await proxyTo(replyWith(response))).keys()]).toEqual(["content-length", "proxy-status"]);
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
    { scenario: "uma resposta cortada", behave: replyWith(rawResponse(["HTTP/1.1 200 OK", "Content-Length: 10"], "curto")), error: "http_response_incomplete" },
    { scenario: "uma resposta que não é HTTP", behave: replyWith(Buffer.from("lixo\r\n\r\n")), error: "http_protocol_error" },
    { scenario: "uma cabeça acima de 16 KiB", behave: replyWith(rawResponse(["HTTP/1.1 200 OK", `X-Grande: ${"a".repeat(17 * 1024)}`])), error: "http_response_header_section_size" },
    { scenario: "um backend que não responde a tempo", behave: neverReply, error: "http_response_timeout" },
  ])("identifica $scenario como $error, no backend que falhou", async ({ behave, error }) => {
    const response = await proxyTo(behave);

    expect(headersOf(response).get("proxy-status")).toBe(`frevo; error=${error}; next-hop="${LOCALHOST}:${backend?.port}"`);
  });

  it("no 503, conta o motivo da falha que tirou o último backend do rodízio", async () => {
    const port = await findUnusedPort();

    const response = await createProxyHandler(settingsFor(port))(GET_FROM_BROWSER, BROWSER);

    expect(headersOf(response).get("proxy-status")).toBe(`frevo; error=connection_refused; next-hop="${LOCALHOST}:${port}"`);
  });

  it("no 503 sem nenhuma tentativa, diz só que não há backend disponível", async () => {
    const settings = settingsFor(await findUnusedPort());
    settings.health.listAll().forEach((address) => settings.health.markDown(address, "O backend caiu"));

    const response = await createProxyHandler(settings)(GET_FROM_BROWSER, BROWSER);

    expect(headersOf(response).get("proxy-status")).toBe("frevo; error=destination_unavailable");
  });
});

describe("createProxyHandler e os prazos", () => {
  it("não espera o prazo de resposta por uma conexão que não abre", async () => {
    const health = new BackendHealth([UNROUTABLE_BACKEND]);
    const timeouts = { connectMs: 100, responseMs: 60_000 };
    const handle = createProxyHandler({ balancer: createLoadBalancer("round-robin", health), health, timeouts, rewritePath: KEEP_PATH });

    expect((await handle(GET_FROM_BROWSER, BROWSER)).status).toBe(STATUS_CODE.SERVICE_UNAVAILABLE);
    expect(health.listAvailable()).toEqual([]);
  });

  it("conta o prazo de resposta a partir da conexão aberta, e não o de conexão", async () => {
    backend = await startFakeBackend(neverReply);
    const health = new BackendHealth([{ host: LOCALHOST, port: backend.port }]);
    const timeouts = { connectMs: 20, responseMs: 300 };
    const handle = createProxyHandler({ balancer: createLoadBalancer("round-robin", health), health, timeouts, rewritePath: KEEP_PATH });
    const startedAt = performance.now();

    expect((await handle(GET_FROM_BROWSER, BROWSER)).status).toBe(STATUS_CODE.GATEWAY_TIMEOUT);
    expect(performance.now() - startedAt).toBeGreaterThanOrEqual(250);
  });
});

describe("createProxyHandler quando um backend não aceita a conexão", () => {
  it("responde 503 explicando que o backend recusou a conexão", async () => {
    const response = await createProxyHandler(settingsFor(await findUnusedPort()))(GET_FROM_BROWSER, BROWSER);

    expect(response.status).toBe(STATUS_CODE.SERVICE_UNAVAILABLE);
    expect(String(response.body)).toMatch(/^Nenhum backend está disponível.*\n- O backend em .+ recusou a conexão/);
  });

  it("repete a requisição no próximo backend de pé", async () => {
    backend = await startFakeBackend(replyWith(CREATED));

    const response = await createProxyHandler(settingsAcross("round-robin", [await findUnusedPort(), backend.port]))(GET_FROM_BROWSER, BROWSER);

    expect(response.status).toBe(201);
    expect(backend.received).toHaveLength(1);
  });

  it("tira do rodízio o backend que recusou a conexão", async () => {
    backend = await startFakeBackend(replyWith(CREATED));
    const settings = settingsAcross("round-robin", [await findUnusedPort(), backend.port]);

    await createProxyHandler(settings)(GET_FROM_BROWSER, BROWSER);

    expect(settings.health.listAvailable()).toEqual([{ host: LOCALHOST, port: backend.port }]);
  });

  it("não repete a requisição num backend que já aceitou a conexão", async () => {
    backend = await startFakeBackend(resetConnection);
    secondBackend = await startFakeBackend(replyWith(CREATED));

    const response = await createProxyHandler(settingsAcross("round-robin", [backend.port, secondBackend.port]))(GET_FROM_BROWSER, BROWSER);

    expect(response.status).toBe(STATUS_CODE.BAD_GATEWAY);
    expect(secondBackend.received).toHaveLength(0);
  });

  it("responde 503 sem tentar quando nenhum backend está de pé", async () => {
    backend = await startFakeBackend(replyWith(CREATED));
    const settings = settingsFor(backend.port);
    settings.health.listAll().forEach((address) => settings.health.markDown(address, "O backend caiu"));

    expect((await createProxyHandler(settings)(GET_FROM_BROWSER, BROWSER)).status).toBe(STATUS_CODE.SERVICE_UNAVAILABLE);
    expect(backend.received).toHaveLength(0);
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
    const handle = createProxyHandler(settingsAcross("least-connections", [backend.port, secondBackend.port]));

    const stuck = handle(GET_FROM_BROWSER, BROWSER);
    await handle(GET_FROM_BROWSER, BROWSER);
    await handle(GET_FROM_BROWSER, BROWSER);
    await stuck;

    expect([backend.received.length, secondBackend.received.length]).toEqual([1, 2]);
  });

  it("devolve o backend ao balanceador também quando responde 502", async () => {
    backend = await startFakeBackend(resetConnection);
    const release = vi.fn();

    await createProxyHandler(settingsWith(lendingOnce(backend.port, release)))(GET_FROM_BROWSER, BROWSER);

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
    const proxy = createHttpServer(createProxyHandler(settingsAcross("round-robin", [backend.port, secondBackend.port])));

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
  return settingsAcross("round-robin", [port], rewritePath);
}

function settingsAcross(strategy: BalancingStrategy, ports: NonEmptyArray<number>, rewritePath: PathRewrite = KEEP_PATH): ProxySettings {
  const health = new BackendHealth(localBackendsAt(ports));
  return { balancer: createLoadBalancer(strategy, health), health, timeouts: SHORT_TIMEOUTS, rewritePath };
}

function localBackendsAt([first, ...rest]: NonEmptyArray<number>): BackendList {
  const localBackendAt = (port: number): BackendAddress => ({ host: LOCALHOST, port });
  return [localBackendAt(first), ...rest.map(localBackendAt)];
}

// Com um balanceador de teste, a saúde só existe porque o handler a exige: nenhum backend dela é emprestado.
function settingsWith(balancer: LoadBalancer): ProxySettings {
  return { balancer, health: new BackendHealth([UNUSED_BACKEND]), timeouts: SHORT_TIMEOUTS, rewritePath: KEEP_PATH };
}

// Um balanceador que empresta sempre o mesmo backend e avisa o teste quando ele é devolvido.
function lendingOnce(port: number, release: () => void): LoadBalancer {
  return { acquire: () => succeed({ backend: { host: LOCALHOST, port }, release }) };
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