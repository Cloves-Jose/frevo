import { RESPONSE_ORIGIN } from "@frevo/events";
import net from "node:net";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createDashboardHandler, startDashboard } from "../../src/dashboard/dashboard-server.js";
import { TrafficHub } from "../../src/dashboard/traffic-hub.js";
import { route } from "../../src/router.js";
import { createHttpServer } from "../../src/server.js";
import { recordTraffic } from "../../src/traffic/traffic-recording.js";
import { trafficSettingsFor } from "../../src/traffic/traffic-settings.js";
import { HOST } from "../support/http-request.js";
import { receiveUntilContains, sendRaw } from "../support/tcp-client.js";
import { closeServer, listenOnFreePort, silenceServerLogs } from "../support/tcp-server.js";

const servers: net.Server[] = [];

async function start(server: net.Server): Promise<number> {
  servers.push(server);
  return listenOnFreePort(server);
}

describe("servidor do dashboard", () => {
  beforeEach(() => silenceServerLogs());
  afterEach(async () => {
    await Promise.all(servers.splice(0).map(closeServer));
  });

  it("transmite em SSE o tráfego que passou pelo frevo", async () => {
    const hub = new TrafficHub();
    const appPort = await start(createHttpServer(recordTraffic(route, trafficSettingsFor(hub, RESPONSE_ORIGIN.APPLICATION))));
    const dashboardPort = await start(createHttpServer(createDashboardHandler(hub)));

    await sendRaw(appPort, Buffer.from(`GET /health HTTP/1.1\r\n${HOST}\r\nConnection: close\r\n\r\n`));
    const received = await receiveUntilContains(
      { port: dashboardPort, pieces: [`GET /api/events?since=0 HTTP/1.1\r\n${HOST}\r\n\r\n`] },
      '"phase":"finished"',
    );

    expect(received).toMatch(/event: exchange\ndata: \{[^\n]*"target":"\/health"/);
  });

  it("avisa, sem derrubar o frevo, quando a porta está ocupada", async () => {
    const busyPort = await start(net.createServer());

    const dashboard = startDashboard(new TrafficHub(), busyPort);
    await new Promise((resolve) => dashboard.once("error", resolve));

    expect(console.error).toHaveBeenCalledWith(expect.stringContaining(`O dashboard não subiu na porta ${busyPort}`));
  });
});
