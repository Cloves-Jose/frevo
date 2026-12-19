import { CONNECTION_USE, ATTEMPT_RESPONDED, EXCHANGE_KIND, FAILED_HOP, PROXY_ERROR, RESPONSE_ORIGIN, type Attempt, type ExchangeEvent } from "@frevo/events";
import { describe, expect, it } from "vitest";

import { describeTimeline, layOutSteps, STEP_TONE, stepDurationOf } from "../../../../src/pages/exchange/lib/timeline";
import { LOCALE } from "../../../../src/shared/i18n";
import { buildExchange, buildFailedExchange } from "../../../support/traffic-snapshot";

const ANSWERED: Attempt = { backend: "localhost:3000", outcome: ATTEMPT_RESPONDED, connection: CONNECTION_USE.NEW };
const REFUSED: Attempt = { backend: "localhost:3001", outcome: PROXY_ERROR.CONNECTION_REFUSED, connection: CONNECTION_USE.NEW };

function describeSteps(exchange: ExchangeEvent): [string, number, number | undefined][] {
  return describeTimeline(exchange, LOCALE.PT_BR).map(({ label, startMs, endMs }) => [label, startMs, endMs]);
}

function tonesOf(exchange: ExchangeEvent): string[] {
  return describeTimeline(exchange, LOCALE.PT_BR).map(({ tone }) => tone);
}

describe("describeTimeline", () => {
  it("mostra cada passo de uma troca com o backend, com a chegada antes do zero", () => {
    const timings = { receiveMs: 2, connectMs: 3, sentMs: 5, firstByteMs: 40, totalMs: 42 };

    expect(describeSteps({ ...buildExchange("1"), attempts: [ANSWERED], timings })).toEqual([
      ["Requisição lida do cliente", -2, 0],
      ["Conexão com o backend", 0, 3],
      ["Envio ao backend", 3, 5],
      ["Espera pela resposta", 5, 40],
      ["200 enviado ao cliente", 40, 42],
    ]);
  });

  it("diz que a conexão foi reaproveitada, sem tempo para abrir", () => {
    const timings = { connectMs: 0, sentMs: 1, firstByteMs: 10, totalMs: 11 };
    const reused = { ...ANSWERED, connection: CONNECTION_USE.REUSED };

    expect(describeSteps({ ...buildExchange("1"), attempts: [reused], timings })[0]).toEqual(["Conexão reaproveitada", 0, 0]);
  });

  it("põe a latência simulada antes da tentativa, e conta os tempos do backend depois dela", () => {
    const timings = { connectMs: 3, sentMs: 5, firstByteMs: 240, totalMs: 242 };
    const exchange = { ...buildExchange("1"), attempts: [ANSWERED], timings, chaos: { latencyMs: 200 } };

    expect(describeSteps(exchange)).toEqual([
      ["Latência simulada (chaos)", 0, 200],
      ["Conexão com o backend", 200, 203],
      ["Envio ao backend", 203, 205],
      ["Espera pela resposta", 205, 240],
      ["200 enviado ao cliente", 240, 242],
    ]);
    expect(tonesOf(exchange)[0]).toBe(STEP_TONE.SIMULATED);
  });

  it("não inventa um passo de latência quando o chaos só provocou uma falha", () => {
    expect(describeSteps({ ...buildExchange("1"), attempts: [ANSWERED], chaos: { fault: "cut" } })[0]?.[0]).toBe("Conexão com o backend");
  });

  it("põe a latência simulada antes de uma decisão do próprio frevo, como um 429", () => {
    const exchange = { ...buildExchange("1"), timings: { firstByteMs: 201 }, chaos: { latencyMs: 200 } };

    expect(describeSteps(exchange)[1]?.slice(1)).toEqual([200, 201]);
  });

  it("para na conexão quando ela não abriu, e marca a falha ali", () => {
    const exchange = { ...buildFailedExchange("1"), attempts: [REFUSED], timings: { firstByteMs: 4, totalMs: 5 } };

    expect(describeSteps(exchange)[0]).toEqual(["Conexão com o backend", 0, 4]);
    expect(tonesOf(exchange)).toEqual([STEP_TONE.FAILED, STEP_TONE.ERROR_RESPONSE]);
  });

  it("junta várias tentativas num passo só, porque o evento não diz quando cada uma começou", () => {
    const timings = { connectMs: 1, sentMs: 2, firstByteMs: 30, totalMs: 31 };

    expect(describeSteps({ ...buildExchange("1"), attempts: [REFUSED, ANSWERED], timings })[0]).toEqual(["2 tentativas nos backends", 0, 30]);
  });

  it("numa recusa, mostra a espera pela requisição que não chegou inteira", () => {
    const { request: _, ...refused } = buildExchange("1");

    expect(describeSteps(refused)[0]?.[0]).toBe("Espera pela requisição");
  });

  it("distingue a resposta das rotas da aplicação de uma decisão do proxy", () => {
    const answeredBy = (origin: ExchangeEvent["response"]["origin"]) => {
      const exchange = buildExchange("1");
      return describeSteps({ ...exchange, response: { ...exchange.response, origin } })[0]?.[0];
    };

    expect(answeredBy(RESPONSE_ORIGIN.APPLICATION)).toBe("Resposta preparada pelo frevo");
    expect(answeredBy(RESPONSE_ORIGIN.PROXY)).toBe("Decisão do frevo");
  });

  it("marca a falha no envio quando o corpo da resposta parou no meio", () => {
    const failed = buildFailedExchange("1");
    const exchange = { ...failed, attempts: [ANSWERED], error: { ...failed.error, hop: FAILED_HOP.RESPONSE_BODY } };

    expect(tonesOf(exchange)).toEqual([STEP_TONE.NORMAL, STEP_TONE.FAILED]);
  });

  it("deixa sem fim o último passo de um túnel ainda aberto", () => {
    expect(describeSteps({ ...buildExchange("1"), kind: EXCHANGE_KIND.WEBSOCKET }).at(-1)).toEqual(["Túnel aberto", 1, undefined]);
  });
});

describe("layOutSteps", () => {
  const step = (startMs: number, endMs?: number) => ({ label: "passo", startMs, endMs, tone: STEP_TONE.NORMAL });

  it("reparte a linha do tempo inteira, a partir do passo que começou antes do zero", () => {
    const [arrival, answer] = layOutSteps([step(-10, 0), step(0, 30)]);

    expect(arrival).toMatchObject({ offsetPercent: 0, widthPercent: 25 });
    expect(answer).toMatchObject({ offsetPercent: 25, widthPercent: 75 });
  });

  it("não divide por zero quando tudo aconteceu no mesmo instante", () => {
    expect(layOutSteps([step(0, 0)])[0]).toMatchObject({ offsetPercent: 0, widthPercent: 0 });
  });
});

describe("stepDurationOf", () => {
  it("nunca é negativa, mesmo se o aviso do envio chegou depois da resposta", () => {
    expect(stepDurationOf({ label: "passo", startMs: 5, endMs: 4, tone: STEP_TONE.NORMAL })).toBe(0);
  });
});
