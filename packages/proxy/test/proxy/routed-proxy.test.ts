import { RESPONSE_ORIGIN } from "@frevo/events";
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { HttpResponse } from "../../src/http/response.js";
import { STATUS_CODE } from "../../src/http/status.js";
import { BackendHealth } from "../../src/proxy/backend-health.js";
import type { BackendList } from "../../src/proxy/backend-address.js";
import { createConnectionPool } from "../../src/proxy/connection-pool.js";
import { InFlightRequests } from "../../src/proxy/in-flight-requests.js";
import { KEEP_PATH } from "../../src/proxy/path-rewrite.js";
import { listBackends, type ProxyRoute, type RouteList } from "../../src/proxy/route.js";
import { createRoutedProxy } from "../../src/proxy/routed-proxy.js";
import { findUnusedPort, replyWith, startFakeBackend, type FakeBackend } from "../support/fake-backend.js";
import { expectingHttpResponses } from "../support/handler-response.js";
import { buildRequest } from "../support/http-request.js";
import { rawResponse } from "../support/http-response.js";
import { TEST_LOCALE } from "../support/language.js";
import { LogBook } from "../support/log-book.js";
import { SHORT_TIMEOUTS } from "../support/proxy-settings.js";
import { LOCALHOST, silenceServerLogs } from "../support/tcp-server.js";

const BROWSER = { remoteAddress: "192.0.2.7", receiveMs: 0 };

let api: FakeBackend;
let web: FakeBackend;
let logger: LogBook;

beforeAll(() => silenceServerLogs());

beforeEach(async () => {
  logger = new LogBook();
  api = await startFakeBackend(replyWith(rawResponse(["HTTP/1.1 200 OK", "Content-Length: 3"], "api")));
  web = await startFakeBackend(replyWith(rawResponse(["HTTP/1.1 200 OK", "Content-Length: 3"], "web")));
});

afterEach(async () => {
  await Promise.all([api.close(), web.close()]);
});

function routeTo(prefix: string, ...[first, ...rest]: [number, ...number[]]): ProxyRoute {
  const backends: BackendList = [addressAt(first), ...rest.map(addressAt)];
  return { prefix, backends, strategy: "round-robin" };
}

function addressAt(port: number): { host: string; port: number } {
  return { host: LOCALHOST, port };
}

async function request(routes: RouteList, target: string): Promise<HttpResponse> {
  const health = new BackendHealth(listBackends(routes));
  const settings = { health, connections: createConnectionPool(health), inFlight: new InFlightRequests(), rewritePath: KEEP_PATH, timeouts: SHORT_TIMEOUTS, logger, locale: TEST_LOCALE };
  return expectingHttpResponses(createRoutedProxy(routes, settings))(buildRequest({ target }), BROWSER);
}

function targetsReceivedBy(backend: FakeBackend): string[] {
  return backend.received.map(({ target }) => target);
}

describe("createRoutedProxy", () => {
  it("encaminha ao backend da rota do caminho, sem mudá-lo", async () => {
    await request([routeTo("/", web.port), routeTo("/api", api.port)], "/api/users?page=2");

    expect([targetsReceivedBy(api), targetsReceivedBy(web)]).toEqual([["/api/users?page=2"], []]);
  });

  it('entrega à rota "/" o que as outras não atendem', async () => {
    await request([routeTo("/api", api.port), routeTo("/", web.port)], "/apis");

    expect(targetsReceivedBy(web)).toEqual(["/apis"]);
  });

  it.each([{ order: "antes" }, { order: "depois" }])("o prefixo mais longo vence, declarado $order do mais curto", async ({ order }) => {
    const longer = routeTo("/api/admin", web.port);
    const shorter = routeTo("/api", api.port);

    await request(order === "antes" ? [longer, shorter] : [shorter, longer], "/api/admin/users");

    expect(targetsReceivedBy(web)).toEqual(["/api/admin/users"]);
  });

  it("com os backends da rota fora do ar, responde 503 sem recorrer aos de outra", async () => {
    const response = await request([routeTo("/api", await findUnusedPort()), routeTo("/", web.port)], "/api");

    expect([response.status, web.received]).toEqual([STATUS_CODE.SERVICE_UNAVAILABLE, []]);
  });
});

describe("createRoutedProxy com a rota reescrita", () => {
  it("troca o prefixo na requisição e o desfaz no Location e nos cookies da resposta", async () => {
    await api.close();
    api = await startFakeBackend(replyWith(rawResponse(["HTTP/1.1 302 Found", "Location: /v1/login", "Set-Cookie: a=1; Path=/v1", "Set-Cookie: b=2; Path=/", "Content-Length: 0"])));

    const { headers } = await request([{ ...routeTo("/api", api.port), rewriteTo: "/v1" }], "/api/me");

    expect(targetsReceivedBy(api)).toEqual(["/v1/me"]);
    expect([headers?.get("location"), headers?.get("set-cookie")]).toEqual([["/api/login"], ["a=1; Path=/api", "b=2; Path=/"]]);
  });

  it("não muda o caminho das outras rotas", async () => {
    await request([{ ...routeTo("/api", api.port), rewriteTo: "/v1" }, routeTo("/", web.port)], "/users");

    expect(targetsReceivedBy(web)).toEqual(["/users"]);
  });
});

describe("createRoutedProxy sem uma rota para o caminho", () => {
  it("responde 404 dizendo quais rotas existem", async () => {
    const response = await request([routeTo("/api", api.port), routeTo("/auth", web.port)], "/users");

    expect(response.status).toBe(STATUS_CODE.NOT_FOUND);
    expect(String(response.body)).toContain("As rotas são: /api, /auth");
  });

  it("identifica o 404 como do proxy, no Proxy-Status e no registro do tráfego", async () => {
    const response = await request([routeTo("/api", api.port)], "/users");

    expect(response.headers?.get("proxy-status")).toBe("frevo; error=destination_not_found");
    expect(response.report).toMatchObject({ origin: RESPONSE_ORIGIN.PROXY, error: { type: "destination_not_found", hop: "frevo", status: 404 } });
  });

  it("não procura nenhum backend", async () => {
    await request([routeTo("/api", api.port)], "/users");

    expect(api.received).toEqual([]);
  });

  it("loga a explicação com o requestId", async () => {
    await request([routeTo("/api", api.port)], "/users");

    expect(logger.at("warn").at(-1)).toMatchObject({ message: expect.stringContaining('Nenhuma rota do frevo atende "/users"'), fields: { status: 404 } });
  });
});
