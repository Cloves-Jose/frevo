import { BACKEND_STATE, RESPONSE_ORIGIN, STREAM_EVENT } from "@frevo/events";
import net from "node:net";
import { setTimeout as delay } from "node:timers/promises";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { DashboardSources } from "../../src/dashboard/dashboard-sources.js";
import { createDashboardHandler, startDashboard, type DashboardSettings } from "../../src/dashboard/dashboard-server.js";
import { TrafficHub, type StreamMessage } from "../../src/dashboard/traffic-hub.js";
import { createApplicationRouter } from "../../src/router.js";
import { respondToRefusalsIn } from "../../src/http/refusal.js";
import { createHttpServer } from "../../src/server.js";
import { recordRefusals } from "../../src/traffic/refusal-recording.js";
import { createReplayer } from "../../src/traffic/replay.js";
import { RequestArchive } from "../../src/traffic/request-archive.js";
import { recordTraffic } from "../../src/traffic/traffic-recording.js";
import { trafficSettingsFor } from "../../src/traffic/traffic-settings.js";
import { buildBackendStatus, FakeBackends, sourcesFor } from "../support/dashboard-sources.js";
import { BUILT_PAGE, DashboardUiFixture } from "../support/dashboard-ui.js";
import { HOST } from "../support/http-request.js";
import { TEST_LOCALE } from "../support/language.js";
import { LogBook } from "../support/log-book.js";
import { receiveUntilContains, sendRaw } from "../support/tcp-client.js";
import { closeServer, listenOnFreePort, LOCALHOST, silenceServerLogs } from "../support/tcp-server.js";

const route = createApplicationRouter(TEST_LOCALE);
const ANY_FREE_PORT = 0;
const SHORT_METRICS_INTERVAL_MS = 10;
// Tempo para vários intervalos de métricas passarem.
const SEVERAL_INTERVALS_MS = 60;

const servers: net.Server[] = [];
let ui: DashboardUiFixture;

beforeAll(async () => {
  ui = await DashboardUiFixture.create();
});

afterAll(async () => {
  await ui.remove();
});

async function start(server: net.Server): Promise<number> {
  servers.push(server);
  return listenOnFreePort(server);
}

// O dashboard como o frevo o sobe, numa porta livre, com as métricas a cada 10 ms e o build de exemplo.
function settingsFor(overrides: Partial<DashboardSettings> = {}): DashboardSettings {
  return {
    port: ANY_FREE_PORT,
    host: LOCALHOST,
    metricsIntervalMs: SHORT_METRICS_INTERVAL_MS,
    uiDirectory: ui.builtDirectory,
    logger: new LogBook(),
    locale: TEST_LOCALE,
    ...overrides,
  };
}

async function startDashboardOnFreePort(sources: DashboardSources, settings = settingsFor()): Promise<number> {
  const dashboard = startDashboard(sources, settings);
  servers.push(dashboard);
  await new Promise((resolve) => dashboard.once("listening", resolve));
  return (dashboard.address() as net.AddressInfo).port;
}

function countMetrics(hub: TrafficHub): () => number {
  const received: StreamMessage[] = [];
  hub.subscribe((message) => received.push(message));
  return () => received.filter(({ event }) => event.name === STREAM_EVENT.METRICS).length;
}

function requestEvents(port: number): { port: number; pieces: string[] } {
  return { port, pieces: [`GET /api/events HTTP/1.1\r\n${HOST}\r\n\r\n`] };
}

describe("servidor do dashboard", () => {
  beforeEach(() => silenceServerLogs());
  afterEach(async () => {
    await Promise.all(servers.splice(0).map(closeServer));
  });

  it("transmite em SSE o tráfego que passou pelo frevo", async () => {
    const hub = new TrafficHub();
    const appPort = await start(createHttpServer(recordTraffic(route, trafficSettingsFor({ recorder: hub, logger: new LogBook(), locale: TEST_LOCALE, archive: new RequestArchive() }, RESPONSE_ORIGIN.APPLICATION))));
    const dashboardPort = await start(createHttpServer(createDashboardHandler(sourcesFor(hub))));

    await sendRaw(appPort, Buffer.from(`GET /health HTTP/1.1\r\n${HOST}\r\nConnection: close\r\n\r\n`));
    const received = await receiveUntilContains(
      { port: dashboardPort, pieces: [`GET /api/events?since=0 HTTP/1.1\r\n${HOST}\r\n\r\n`] },
      '"phase":"finished"',
    );

    expect(received).toMatch(/event: exchange\ndata: \{[^\n]*"target":"\/health"/);
  });

  it("repete pelo frevo a troca pedida pelo painel, que aparece no stream como a repetição dela", async () => {
    const hub = new TrafficHub();
    const traffic = trafficSettingsFor({ recorder: hub, logger: new LogBook(), locale: TEST_LOCALE, archive: new RequestArchive() }, RESPONSE_ORIGIN.APPLICATION);
    const appPort = await start(createHttpServer(recordTraffic(route, traffic)));
    const dashboardPort = await start(createHttpServer(createDashboardHandler(sourcesFor(hub, { replay: createReplayer(route, traffic) }))));
    await sendRaw(appPort, Buffer.from(`GET /health HTTP/1.1\r\n${HOST}\r\nConnection: close\r\n\r\n`));

    const answer = await sendRaw(dashboardPort, Buffer.from(`POST /api/exchanges/1/replay HTTP/1.1\r\n${HOST}\r\nContent-Length: 0\r\nConnection: close\r\n\r\n`));
    const received = await receiveUntilContains(
      { port: dashboardPort, pieces: [`GET /api/events?since=0 HTTP/1.1\r\n${HOST}\r\n\r\n`] },
      '"replayOf":"1"',
    );

    expect(String(answer)).toMatch(/^HTTP\/1\.1 202 Accepted[\s\S]*\{"id":"2"\}$/);
    expect(received).toMatch(/"id":"2"[^\n]*"replayOf":"1"[^\n]*"target":"\/health"/);
  });

  it("transmite em SSE a requisição que a conexão recusou", async () => {
    const hub = new TrafficHub();
    const refuse = recordRefusals(respondToRefusalsIn(TEST_LOCALE), trafficSettingsFor({ recorder: hub, logger: new LogBook(), locale: TEST_LOCALE, archive: new RequestArchive() }, RESPONSE_ORIGIN.APPLICATION));
    const appPort = await start(createHttpServer(route, { refuse }));
    const dashboardPort = await start(createHttpServer(createDashboardHandler(sourcesFor(hub))));

    await sendRaw(appPort, Buffer.from("LIXO\r\n\r\n"));
    const received = await receiveUntilContains(
      { port: dashboardPort, pieces: [`GET /api/events?since=0 HTTP/1.1\r\n${HOST}\r\n\r\n`] },
      '"phase":"finished"',
    );

    expect(received).toMatch(/"received":\{"firstLine":"LIXO"[^\n]*"type":"http_request_error"/);
  });

  it("envia as métricas a cada intervalo, sem id", async () => {
    const port = await startDashboardOnFreePort(sourcesFor(new TrafficHub(), { openConnections: () => 7 }));

    const received = await receiveUntilContains(requestEvents(port), '"openConnections":7');

    expect([received.includes("event: metrics\ndata: {"), received.includes("id:")]).toEqual([true, false]);
  });

  it("para de enviar as métricas quando o servidor fecha", async () => {
    const hub = new TrafficHub();
    await startDashboardOnFreePort(sourcesFor(hub));
    const metricsSent = countMetrics(hub);

    await Promise.all(servers.splice(0).map(closeServer));
    const afterClosing = metricsSent();
    await delay(SEVERAL_INTERVALS_MS);

    expect(metricsSent()).toBe(afterClosing);
  });

  it("registra no stream as quedas e as voltas dos backends", async () => {
    const hub = new TrafficHub();
    const backends = new FakeBackends([]);
    await startDashboardOnFreePort(sourcesFor(hub, { backends }));

    backends.announce(buildBackendStatus("localhost:3001", { state: BACKEND_STATE.DOWN }));

    expect(hub.entriesAfter(0).map(({ event }) => event.name)).toEqual([STREAM_EVENT.BACKEND]);
  });

  it("avisa, sem derrubar o frevo, quando a porta está ocupada", async () => {
    const busyPort = await start(net.createServer());
    const logger = new LogBook();

    const dashboard = startDashboard(sourcesFor(new TrafficHub()), settingsFor({ port: busyPort, logger }));
    await new Promise((resolve) => dashboard.once("error", resolve));

    expect(logger.last()).toMatchObject({ level: "warn", message: expect.stringContaining(`O dashboard não subiu na porta ${busyPort}`) });
  });

  it("aberto a outras máquinas, avisa que mostra credenciais e como publicar a porta", async () => {
    const logger = new LogBook();
    await startDashboardOnFreePort(sourcesFor(new TrafficHub()), settingsFor({ host: "0.0.0.0", logger }));

    expect(logger.at("warn").map(({ message }) => message)).toEqual([expect.stringMatching(/escuta em 0\.0\.0\.0.+credenciais.+-p 127\.0\.0\.1:/)]);
  });

  it("só na própria máquina, não avisa nada", async () => {
    const logger = new LogBook();
    await startDashboardOnFreePort(sourcesFor(new TrafficHub()), settingsFor({ host: LOCALHOST, logger }));

    expect(logger.at("warn")).toEqual([]);
  });

  it("aberto a outras máquinas, continua recusando outro nome no Host", async () => {
    const port = await startDashboardOnFreePort(sourcesFor(new TrafficHub()), settingsFor({ host: "0.0.0.0" }));

    const received = await sendRaw(port, Buffer.from("GET /api/snapshot HTTP/1.1\r\nHost: 192.168.0.10:8081\r\nConnection: close\r\n\r\n"));

    expect(received).toContain("403 Forbidden");
  });

  it("escreve as conexões do painel no logger escolhido", async () => {
    const logger = new LogBook();
    const port = await startDashboardOnFreePort(sourcesFor(new TrafficHub()), settingsFor({ logger }));

    await sendRaw(port, Buffer.from(`GET /api/snapshot HTTP/1.1\r\n${HOST}\r\nConnection: close\r\n\r\n`));

    expect(logger.at("debug").map(({ message }) => message)).toContainEqual(expect.stringContaining("Nova conexão de"));
  });

  it("entrega o painel da pasta configurada", async () => {
    const port = await startDashboardOnFreePort(sourcesFor(new TrafficHub()));

    const received = await sendRaw(port, Buffer.from(`GET / HTTP/1.1\r\n${HOST}\r\nConnection: close\r\n\r\n`));

    expect(received).toContain(BUILT_PAGE);
  });

  it("anuncia o endereço do painel compilado", async () => {
    const logger = new LogBook();

    const port = await startDashboardOnFreePort(sourcesFor(new TrafficHub()), settingsFor({ logger }));

    expect(logger.at("info").map(({ message }) => message)).toContain(`Dashboard em http://localhost:${port}`);
  });

  it("anuncia só a API, e como compilar o painel, quando ele não foi compilado", async () => {
    const logger = new LogBook();

    await startDashboardOnFreePort(sourcesFor(new TrafficHub()), settingsFor({ uiDirectory: ui.unbuiltDirectory, logger }));

    expect(logger.at("info").map(({ message }) => message)).toContainEqual(expect.stringContaining("o painel não foi compilado"));
  });
});
