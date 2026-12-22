import { DASHBOARD_PATH, STREAM_EVENT } from "@frevo/events";
import { describe, expect, it, vi } from "vitest";

import { createDashboardApi, REPLAY_OUTCOME, type StreamHandlers } from "../../../src/shared/api";
import { EventSources } from "../../support/fake-event-source";
import { buildBackend, buildExchange, buildFailedExchange, buildMetrics, buildSnapshot } from "../../support/traffic-snapshot";

const HTTP_UNAVAILABLE = 503;

function apiWith(fetch: (path: string, init?: RequestInit) => Promise<Response>, sources = new EventSources()) {
  return createDashboardApi({ fetch, openEventSource: sources.open });
}

function recordingHandlers(): StreamHandlers {
  return { onOpen: vi.fn(), onMessage: vi.fn(), onInterrupted: vi.fn(), onClosed: vi.fn() };
}

function openRecordedStream(since = "0") {
  const sources = new EventSources();
  const handlers = recordingHandlers();
  const subscription = apiWith(() => Promise.reject(new Error("sem fetch")), sources).openStream(since, handlers);
  return { source: sources.latest(), handlers, subscription };
}

describe("fetchSnapshot", () => {
  it("pede o snapshot no caminho do contrato e devolve o JSON lido", async () => {
    const snapshot = buildSnapshot({ exchanges: [buildExchange("1")], lastEventId: "7" });
    const fetch = vi.fn(async () => new Response(JSON.stringify(snapshot)));

    await expect(apiWith(fetch).fetchSnapshot()).resolves.toEqual(snapshot);
    expect(fetch).toHaveBeenCalledWith(DASHBOARD_PATH.SNAPSHOT);
  });

  it("falha quando a resposta não é um sucesso", async () => {
    const fetch = async () => new Response("indisponível", { status: HTTP_UNAVAILABLE });

    await expect(apiWith(fetch).fetchSnapshot()).rejects.toThrow(`respondeu ${HTTP_UNAVAILABLE}`);
  });
});

describe("replayExchange", () => {
  it("pede a repetição por POST no caminho da troca", async () => {
    const fetch = vi.fn(async () => new Response(JSON.stringify({ id: "8" }), { status: 202 }));

    await apiWith(fetch).replayExchange("a/7");

    expect(fetch).toHaveBeenCalledWith("/api/exchanges/a%2F7/replay", { method: "POST" });
  });

  it("devolve o id da troca nova", async () => {
    const fetch = async () => new Response(JSON.stringify({ id: "8" }), { status: 202 });

    await expect(apiWith(fetch).replayExchange("7")).resolves.toEqual({ kind: REPLAY_OUTCOME.STARTED, id: "8" });
  });

  it("diz quando a troca não está mais guardada", async () => {
    const fetch = async () => new Response("não guardada", { status: 404 });

    await expect(apiWith(fetch).replayExchange("7")).resolves.toEqual({ kind: REPLAY_OUTCOME.MISSING });
  });

  it("falha com qualquer outra resposta", async () => {
    const fetch = async () => new Response("indisponível", { status: HTTP_UNAVAILABLE });

    await expect(apiWith(fetch).replayExchange("7")).rejects.toThrow(`respondeu ${HTTP_UNAVAILABLE}`);
  });
});

describe("openStream", () => {
  it("abre o stream de eventos continuando da posição pedida", () => {
    const { source } = openRecordedStream("42");

    expect(source.url).toBe(`${DASHBOARD_PATH.EVENTS}?since=42`);
  });

  it("avisa quando o stream abre", () => {
    const { source, handlers } = openRecordedStream();

    source.open();

    expect(handlers.onOpen).toHaveBeenCalledOnce();
  });

  it("entrega uma troca com a posição dela no stream", () => {
    const { source, handlers } = openRecordedStream();
    const exchange = buildExchange("3");

    source.emit(STREAM_EVENT.EXCHANGE, exchange, "8");

    expect(handlers.onMessage).toHaveBeenCalledWith({ name: STREAM_EVENT.EXCHANGE, event: exchange, position: 8 });
  });

  it("entrega a última falha com a posição dela no stream", () => {
    const { source, handlers } = openRecordedStream();
    const failure = buildFailedExchange("4");

    source.emit(STREAM_EVENT.FAILURE, failure, "10");

    expect(handlers.onMessage).toHaveBeenCalledWith({ name: STREAM_EVENT.FAILURE, event: failure, position: 10 });
  });

  it("entrega a transição de um backend com a posição dela no stream", () => {
    const { source, handlers } = openRecordedStream();
    const backend = buildBackend("localhost:3001");

    source.emit(STREAM_EVENT.BACKEND, backend, "9");

    expect(handlers.onMessage).toHaveBeenCalledWith({ name: STREAM_EVENT.BACKEND, event: backend, position: 9 });
  });

  it("entrega as métricas sem posição, mesmo com o id repetido do último evento", () => {
    const { source, handlers } = openRecordedStream();
    const metrics = buildMetrics(12);

    source.emit(STREAM_EVENT.METRICS, metrics, "9");

    expect(handlers.onMessage).toHaveBeenCalledWith({ name: STREAM_EVENT.METRICS, event: metrics });
  });

  it("avisa a interrupção quando o EventSource vai reconectar sozinho", () => {
    const { source, handlers } = openRecordedStream();

    source.interrupt();

    expect(handlers.onInterrupted).toHaveBeenCalledOnce();
    expect(handlers.onClosed).not.toHaveBeenCalled();
  });

  it("avisa o fechamento quando o EventSource desiste", () => {
    const { source, handlers } = openRecordedStream();

    source.giveUp();

    expect(handlers.onClosed).toHaveBeenCalledOnce();
    expect(handlers.onInterrupted).not.toHaveBeenCalled();
  });

  it("fecha o EventSource quando a assinatura é encerrada", () => {
    const { source, subscription } = openRecordedStream();

    subscription.close();

    expect(source.closed).toBe(true);
  });
});
