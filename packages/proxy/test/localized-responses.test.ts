import { LOCALE, type Locale } from "@frevo/events";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import type { RequestHandler } from "../src/http/handler.js";
import { BackendHealth } from "../src/proxy/backend-health.js";
import { createConnectionPool } from "../src/proxy/connection-pool.js";
import { InFlightRequests } from "../src/proxy/in-flight-requests.js";
import { KEEP_PATH } from "../src/proxy/path-rewrite.js";
import { limitRateTo } from "../src/proxy/rate-limiter.js";
import { listBackends, type RouteList } from "../src/proxy/route.js";
import { createRoutedProxy } from "../src/proxy/routed-proxy.js";
import { createApplicationRouter } from "../src/router.js";
import { createHttpServer, type HttpServer } from "../src/server.js";
import { recordTraffic } from "../src/traffic/traffic-recording.js";
import { findUnusedPort } from "./support/fake-backend.js";
import { HOST, rawRequest } from "./support/http-request.js";
import { LogBook } from "./support/log-book.js";
import { SHORT_TIMEOUTS } from "./support/proxy-settings.js";
import { sendRaw } from "./support/tcp-client.js";
import { closeServer, listenOnFreePort, LOCALHOST, silenceServerLogs } from "./support/tcp-server.js";
import { settingsRecordingTo, TrafficLog } from "./support/traffic.js";

const GET_USERS = rawRequest(["GET /api/users HTTP/1.1", HOST, "Connection: close"]);
const GET_OUTSIDE = rawRequest(["GET /outside HTTP/1.1", HOST, "Connection: close"]);
const MALFORMED = rawRequest(["LIXO"]);

let server: HttpServer | undefined;

beforeAll(() => silenceServerLogs());

afterEach(async () => {
  await (server && closeServer(server));
  server = undefined;
});

async function answerOf(handle: RequestHandler, { locale, raw }: { locale: Locale; raw: Buffer }): Promise<string> {
  server = createHttpServer(handle, { locale, logger: new LogBook() });
  return sendRaw(await listenOnFreePort(server), raw);
}

// Um proxy na frente de um backend que não está rodando.
async function proxyIn(locale: Locale): Promise<RequestHandler> {
  const routes: RouteList = [{ prefix: "/api", backends: [{ host: LOCALHOST, port: await findUnusedPort() }], strategy: "round-robin" }];
  const health = new BackendHealth(listBackends(routes));
  return createRoutedProxy(routes, { health, connections: createConnectionPool(health), inFlight: new InFlightRequests(), rewritePath: KEEP_PATH, timeouts: SHORT_TIMEOUTS, logger: new LogBook(), locale });
}

function refuseAll(locale: Locale): RequestHandler {
  return limitRateTo({ capacity: 0, refillPerSecond: 1 })(createApplicationRouter(locale), { logger: new LogBook(), locale });
}

function failingIn(locale: Locale): RequestHandler {
  const fail = async (): Promise<never> => Promise.reject(new Error("quebrou"));
  return recordTraffic(fail, { ...settingsRecordingTo(new TrafficLog()), locale });
}

describe("as respostas de erro no idioma escolhido", () => {
  it.each([
    { locale: LOCALE.EN, message: "Malformed request line" },
    { locale: LOCALE.ES, message: "Request line mal formada" },
  ])("a recusa da conexão, em $locale", async ({ locale, message }) => {
    expect(await answerOf(createApplicationRouter(locale), { locale, raw: MALFORMED })).toContain(message);
  });

  it.each([
    { locale: LOCALE.EN, message: "Route not found" },
    { locale: LOCALE.ES, message: "Ruta no encontrada" },
  ])("o 404 das rotas da aplicação, em $locale", async ({ locale, message }) => {
    expect(await answerOf(createApplicationRouter(locale), { locale, raw: GET_OUTSIDE })).toContain(message);
  });

  it.each([
    { locale: LOCALE.EN, message: "No frevo route serves" },
    { locale: LOCALE.ES, message: "Ninguna ruta de frevo atiende" },
  ])("o 404 de um caminho sem rota no proxy, em $locale", async ({ locale, message }) => {
    expect(await answerOf(await proxyIn(locale), { locale, raw: GET_OUTSIDE })).toContain(message);
  });

  it.each([
    { locale: LOCALE.EN, message: "refused the connection" },
    { locale: LOCALE.ES, message: "rechazó la conexión" },
  ])("o 503 de um backend fora do ar, com o motivo, em $locale", async ({ locale, message }) => {
    expect(await answerOf(await proxyIn(locale), { locale, raw: GET_USERS })).toContain(message);
  });

  it.each([
    { locale: LOCALE.EN, message: "frevo refused the request" },
    { locale: LOCALE.ES, message: "frevo rechazó la petición" },
  ])("o 429, em $locale", async ({ locale, message }) => {
    expect(await answerOf(refuseAll(locale), { locale, raw: GET_USERS })).toContain(message);
  });

  it.each([
    { locale: LOCALE.EN, message: "Internal" },
    { locale: LOCALE.ES, message: "interno" },
  ])("o 500 de uma falha inesperada, em $locale", async ({ locale, message }) => {
    expect(await answerOf(failingIn(locale), { locale, raw: GET_USERS })).toContain(message);
  });
});
