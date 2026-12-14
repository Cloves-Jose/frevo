import { BACKEND_STATE, EXCHANGE_PHASE, RETAINED_EXCHANGES, STREAM_EVENT, type ExchangeEvent } from "@frevo/events";
import { describe, expect, it } from "vitest";

import { applyStreamMessage, comesFromRestartedServer, trafficFromSnapshot } from "../../../../src/entities/traffic";
import type { StreamMessage } from "../../../../src/shared/api";
import { buildBackend, buildExchange, buildFailedExchange, buildMetrics, buildSnapshot } from "../../../support/traffic-snapshot";

const LAST_POSITION = 10;

function trafficWith(exchanges: ExchangeEvent[] = []) {
  return trafficFromSnapshot(buildSnapshot({ exchanges, lastEventId: String(LAST_POSITION) }));
}

function exchangeMessage(exchange: ExchangeEvent, position = LAST_POSITION + 1): StreamMessage {
  return { name: STREAM_EVENT.EXCHANGE, event: exchange, position };
}

function exchangeIds(exchanges: readonly ExchangeEvent[]): string[] {
  return exchanges.map(({ id }) => id);
}

describe("trafficFromSnapshot", () => {
  it("guarda a posição do snapshot como número", () => {
    expect(trafficWith().lastPosition).toBe(LAST_POSITION);
  });

  it("guarda a última falha que o servidor mandou", () => {
    const lastFailure = buildFailedExchange("1");

    expect(trafficFromSnapshot(buildSnapshot({ lastFailure })).lastFailure).toEqual(lastFailure);
  });

  it("fica sem falha quando o snapshot não traz uma", () => {
    expect(trafficWith().lastFailure).toBeUndefined();
  });
});

describe("applyStreamMessage", () => {
  it("acrescenta uma troca nova ao fim e avança a posição", () => {
    const traffic = applyStreamMessage(trafficWith([buildExchange("1")]), exchangeMessage(buildExchange("2"), 11));

    expect(exchangeIds(traffic.exchanges)).toEqual(["1", "2"]);
    expect(traffic.lastPosition).toBe(11);
  });

  it("põe a troca terminada no lugar da que começou, sem mudar a ordem", () => {
    const traffic = trafficWith([buildExchange("1"), buildExchange("2")]);
    const finished = buildExchange("1", EXCHANGE_PHASE.FINISHED);

    expect(applyStreamMessage(traffic, exchangeMessage(finished)).exchanges).toEqual([finished, buildExchange("2")]);
  });

  it("guarda só as últimas trocas, como o servidor", () => {
    const full = Array.from({ length: RETAINED_EXCHANGES }, (_, index) => buildExchange(String(index)));

    const traffic = applyStreamMessage(trafficWith(full), exchangeMessage(buildExchange("new")));

    expect(traffic.exchanges).toHaveLength(RETAINED_EXCHANGES);
    expect(traffic.exchanges[0]?.id).toBe("1");
    expect(traffic.exchanges.at(-1)?.id).toBe("new");
  });

  it("troca o estado do backend pelo endereço e avança a posição", () => {
    const down = buildBackend("localhost:3000", { state: BACKEND_STATE.DOWN });

    const traffic = applyStreamMessage(trafficWith(), { name: STREAM_EVENT.BACKEND, event: down, position: 12 });

    expect(traffic.backends).toEqual([down]);
    expect(traffic.lastPosition).toBe(12);
  });

  it("acrescenta um backend que o snapshot não trazia", () => {
    const other = buildBackend("localhost:3001");

    const traffic = applyStreamMessage(trafficWith(), { name: STREAM_EVENT.BACKEND, event: other, position: 11 });

    expect(traffic.backends.map(({ address }) => address)).toEqual(["localhost:3000", "localhost:3001"]);
  });

  it("troca a última falha pela nova e avança a posição", () => {
    const failure = buildFailedExchange("2");

    const traffic = applyStreamMessage(trafficWith(), { name: STREAM_EVENT.FAILURE, event: failure, position: 13 });

    expect([traffic.lastFailure, traffic.lastPosition]).toEqual([failure, 13]);
  });

  it("troca as métricas sem mexer na posição", () => {
    const metrics = buildMetrics(25);

    const traffic = applyStreamMessage(trafficWith(), { name: STREAM_EVENT.METRICS, event: metrics });

    expect(traffic.metrics).toEqual(metrics);
    expect(traffic.lastPosition).toBe(LAST_POSITION);
  });

  it("não altera o tráfego anterior", () => {
    const traffic = trafficWith([buildExchange("1")]);

    applyStreamMessage(traffic, exchangeMessage(buildExchange("2")));

    expect(exchangeIds(traffic.exchanges)).toEqual(["1"]);
  });
});

describe("comesFromRestartedServer", () => {
  it("reconhece o evento que não avança a posição", () => {
    expect(comesFromRestartedServer(trafficWith(), exchangeMessage(buildExchange("1"), LAST_POSITION))).toBe(true);
  });

  it("aceita o evento seguinte", () => {
    expect(comesFromRestartedServer(trafficWith(), exchangeMessage(buildExchange("1"), LAST_POSITION + 1))).toBe(false);
  });

  it("não conclui nada das métricas, que não têm posição", () => {
    const metrics: StreamMessage = { name: STREAM_EVENT.METRICS, event: buildMetrics() };

    expect(comesFromRestartedServer(trafficWith(), metrics)).toBe(false);
  });
});
