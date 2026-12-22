import type { Readable } from "node:stream";
import { describe, expect, it } from "vitest";
import { createDashboardHandler } from "../../src/dashboard/dashboard-server.js";
import type { DashboardSources } from "../../src/dashboard/dashboard-sources.js";
import { TrafficHub } from "../../src/dashboard/traffic-hub.js";
import type { HttpResponse } from "../../src/http/response.js";
import { STATUS_CODE } from "../../src/http/status.js";
import { REPLAY_RESULT, type Replayer } from "../../src/traffic/replay.js";
import { APPLICATION_CONFIGURATION, buildBackendStatus, buildMetricsSample, FakeBackends, sourcesFor } from "../support/dashboard-sources.js";
import { buildExchangeEvent, buildFailedExchangeEvent } from "../support/exchange-event.js";
import { expectHttpResponse } from "../support/handler-response.js";
import { buildRequest } from "../support/http-request.js";
import { expectOpenEndedBody } from "../support/response-body.js";

const CONNECTION = { remoteAddress: "127.0.0.1" };
const LOCAL_HOST = { host: "localhost:8081" };

interface DashboardRequest {
  method?: string;
  target: string;
  headers?: Record<string, string>;
}

async function requestDashboard(hub: TrafficHub, request: DashboardRequest): Promise<HttpResponse> {
  return requestFrom(sourcesFor(hub), request);
}

async function requestFrom(sources: DashboardSources, { method = "GET", target, headers = LOCAL_HOST }: DashboardRequest): Promise<HttpResponse> {
  return expectHttpResponse(await createDashboardHandler(sources)(buildRequest({ method, target, headers }), CONNECTION));
}

// Só a troca "1" está guardada, e a repetição dela é a troca "2".
function replayKeeping(replayed: string[]): Replayer {
  return (exchangeId) => {
    replayed.push(exchangeId);
    return exchangeId === "1" ? { kind: REPLAY_RESULT.STARTED, id: "2" } : { kind: REPLAY_RESULT.MISSING };
  };
}

function requestReplay(target: string, headers: Record<string, string> = LOCAL_HOST): Promise<HttpResponse> {
  return requestFrom(sourcesFor(new TrafficHub(), { replay: replayKeeping([]) }), { method: "POST", target, headers });
}

function hubWithEvents(...ids: string[]): TrafficHub {
  const hub = new TrafficHub();
  ids.forEach((id) => hub.record(buildExchangeEvent(id)));
  return hub;
}

// O que o stream já tem para enviar ao abrir: o reenvio do que o painel perdeu.
function openEvents(response: HttpResponse): Readable {
  return expectOpenEndedBody(response.body).open();
}

function streamedIds(stream: Readable): string[] {
  return [...String(stream.read(stream.readableLength) ?? "").matchAll(/^id: (\d+)$/gm)].map(([, id]) => id ?? "");
}

describe("rotas do dashboard", () => {
  describe("GET /api/snapshot", () => {
    it("responde em JSON", async () => {
      const response = await requestDashboard(new TrafficHub(), { target: "/api/snapshot" });

      expect(response.headers?.get("content-type")).toBe("application/json; charset=utf-8");
    });

    it("traz a configuração, os backends, as métricas do momento, as trocas recentes e a última posição", async () => {
      const backend = buildBackendStatus("localhost:3001", { inFlight: 2 });
      const sources = sourcesFor(hubWithEvents("a"), { backends: new FakeBackends([backend]), openConnections: () => 3 });

      const response = await requestFrom(sources, { target: "/api/snapshot" });

      expect(JSON.parse(String(response.body))).toEqual({
        config: APPLICATION_CONFIGURATION,
        backends: [backend],
        metrics: buildMetricsSample({ openConnections: 3, inFlightByBackend: { "localhost:3001": 2 } }),
        exchanges: [buildExchangeEvent("a")],
        lastEventId: "1",
      });
    });

    it("traz a última falha, quando houve uma", async () => {
      const hub = new TrafficHub();
      const failure = buildFailedExchangeEvent("a");
      hub.record(failure);

      const response = await requestDashboard(hub, { target: "/api/snapshot" });

      expect(JSON.parse(String(response.body))).toMatchObject({ lastFailure: failure, lastEventId: "2" });
    });
  });

  describe("GET /api/traffic.jsonl", () => {
    it("exporta uma troca por linha, em JSON Lines", async () => {
      const response = await requestDashboard(hubWithEvents("a", "b"), { target: "/api/traffic.jsonl" });

      expect(String(response.body)).toBe(`${JSON.stringify(buildExchangeEvent("a"))}\n${JSON.stringify(buildExchangeEvent("b"))}\n`);
    });

    it("pede ao navegador que baixe o arquivo", async () => {
      const response = await requestDashboard(new TrafficHub(), { target: "/api/traffic.jsonl" });

      expect(response.headers?.get("content-disposition")).toBe('attachment; filename="frevo-traffic.jsonl"');
    });
  });

  describe("GET /api/events", () => {
    it("responde um stream de eventos que não vai para o cache", async () => {
      const response = await requestDashboard(new TrafficHub(), { target: "/api/events" });

      expect(Object.fromEntries(response.headers ?? [])).toEqual({ "content-type": "text/event-stream; charset=utf-8", "cache-control": "no-cache" });
    });

    it("sem posição, envia só o que chegar daqui em diante", async () => {
      const response = await requestDashboard(hubWithEvents("a", "b"), { target: "/api/events" });

      expect(streamedIds(openEvents(response))).toEqual([]);
    });

    it("continua a partir do since, depois do snapshot", async () => {
      const response = await requestDashboard(hubWithEvents("a", "b", "c"), { target: "/api/events?since=1" });

      expect(streamedIds(openEvents(response))).toEqual(["2", "3"]);
    });

    it("dá preferência ao Last-Event-ID de uma reconexão sobre o since", async () => {
      const headers = { ...LOCAL_HOST, "last-event-id": "2" };
      const response = await requestDashboard(hubWithEvents("a", "b", "c"), { target: "/api/events?since=1", headers });

      expect(streamedIds(openEvents(response))).toEqual(["3"]);
    });

    it("ignora uma posição que não é um número", async () => {
      const response = await requestDashboard(hubWithEvents("a"), { target: "/api/events?since=abc" });

      expect(streamedIds(openEvents(response))).toEqual([]);
    });
  });

  describe("POST /api/exchanges/:id/replay", () => {
    it("repete a troca pedida", async () => {
      const replayed: string[] = [];

      await requestFrom(sourcesFor(new TrafficHub(), { replay: replayKeeping(replayed) }), { method: "POST", target: "/api/exchanges/1/replay" });

      expect(replayed).toEqual(["1"]);
    });

    it("responde 202 com o id da troca nova, em JSON", async () => {
      const response = await requestReplay("/api/exchanges/1/replay");

      expect(response.status).toBe(STATUS_CODE.ACCEPTED);
      expect(response.headers?.get("content-type")).toBe("application/json; charset=utf-8");
      expect(JSON.parse(String(response.body))).toEqual({ id: "2" });
    });

    it("responde 404 a uma troca que não está mais guardada", async () => {
      const response = await requestReplay("/api/exchanges/7/replay");

      expect(response.status).toBe(STATUS_CODE.NOT_FOUND);
    });

    it("não repete pelo GET", async () => {
      const replayed: string[] = [];

      await requestFrom(sourcesFor(new TrafficHub(), { replay: replayKeeping(replayed) }), { target: "/api/exchanges/1/replay" });

      expect(replayed).toEqual([]);
    });
  });

  describe("pelo Origin", () => {
    it.each(["http://localhost:8081", "http://LOCALHOST:8081"])("atende o pedido feito pelo próprio painel (%s)", async (origin) => {
      const response = await requestReplay("/api/exchanges/1/replay", { ...LOCAL_HOST, origin });

      expect(response.status).toBe(STATUS_CODE.ACCEPTED);
    });

    it("atende quem não diz a origem, como o curl", async () => {
      const response = await requestReplay("/api/exchanges/1/replay");

      expect(response.status).toBe(STATUS_CODE.ACCEPTED);
    });

    it.each(["http://evil.example", "http://localhost:3000", "null"])("recusa com 403 o pedido de outra página (%s), contra CSRF", async (origin) => {
      const replayed: string[] = [];
      const sources = sourcesFor(new TrafficHub(), { replay: replayKeeping(replayed) });

      const response = await requestFrom(sources, { method: "POST", target: "/api/exchanges/1/replay", headers: { ...LOCAL_HOST, origin } });

      expect(response.status).toBe(STATUS_CODE.FORBIDDEN);
      expect(replayed).toEqual([]);
    });
  });

  describe("pelo Host", () => {
    it.each(["localhost", "127.0.0.1:8081", "LOCALHOST:8081"])("atende %s", async (host) => {
      const response = await requestDashboard(new TrafficHub(), { target: "/api/snapshot", headers: { host } });

      expect(response.status).toBe(STATUS_CODE.OK);
    });

    it.each(["evil.example:8081", "localhost.evil.example", "192.168.0.10:8081"])("recusa %s com 403, contra DNS rebinding", async (host) => {
      const response = await requestDashboard(new TrafficHub(), { target: "/api/snapshot", headers: { host } });

      expect(response.status).toBe(STATUS_CODE.FORBIDDEN);
    });

    it("recusa a requisição sem Host com 403", async () => {
      const response = await requestDashboard(new TrafficHub(), { target: "/api/snapshot", headers: {} });

      expect(response.status).toBe(STATUS_CODE.FORBIDDEN);
    });
  });
});
