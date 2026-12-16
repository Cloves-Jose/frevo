import {
  COMPLETION,
  EXCHANGE_KIND,
  EXCHANGE_PHASE,
  FAILED_HOP,
  PROXY_ERROR,
  RESPONSE_ORIGIN,
  TUNNEL_CLOSER,
  type ExchangeEvent,
} from "@frevo/events";
import { describe, expect, it } from "vitest";
import { AccessLog } from "../../src/traffic/access-log.js";
import { buildExchangeEvent } from "../support/exchange-event.js";
import { LogBook } from "../support/log-book.js";

const BACKEND = "localhost:3000";

// Uma troca das rotas da aplicação que terminou: 200 em 12,4 ms, com 4213 bytes de corpo.
function finished(overrides: Partial<ExchangeEvent> = {}): ExchangeEvent {
  const event = buildExchangeEvent("7", EXCHANGE_PHASE.FINISHED);
  return {
    ...event,
    timings: { firstByteMs: 3, totalMs: 12.4 },
    outcome: { completion: COMPLETION.COMPLETE, bodyBytes: 4213 },
    ...overrides,
  };
}

function logged(event: ExchangeEvent): LogBook {
  const logger = new LogBook();
  new AccessLog(logger).record(event);
  return logger;
}

const BAD_GATEWAY = {
  response: { ...finished().response, status: 502, origin: RESPONSE_ORIGIN.PROXY },
  error: { type: PROXY_ERROR.CONNECTION_REFUSED, origin: RESPONSE_ORIGIN.PROXY, hop: FAILED_HOP.FREVO_BACKEND, status: 502 },
};

describe("AccessLog", () => {
  it("escreve uma linha quando a troca termina, com o método, o alvo, o status, a duração, os bytes e o backend", () => {
    expect(logged(finished({ backend: BACKEND })).lines).toEqual([
      expect.objectContaining({ level: "info", message: "GET /7 → 200 em 12 ms, 4213 B, por localhost:3000" }),
    ]);
  });

  it("não escreve nada quando a troca começa", () => {
    expect(logged(buildExchangeEvent("7")).lines).toEqual([]);
  });

  it("leva nos campos o requestId, que liga a linha às do backend, e os dados da mensagem", () => {
    expect(logged(finished({ backend: BACKEND })).last().fields).toEqual({
      requestId: "request-7",
      exchangeId: "7",
      kind: EXCHANGE_KIND.HTTP,
      method: "GET",
      target: "/7",
      status: 200,
      durationMs: 12,
      bytes: 4213,
      backend: "localhost:3000",
    });
  });

  it("escreve sem o backend a troca atendida pelas rotas da aplicação", () => {
    expect(logged(finished()).last().message).toBe("GET /7 → 200 em 12 ms, 4213 B");
  });

  it("diz quanto da duração foi latência simulada pelo chaos", () => {
    expect(logged(finished({ backend: BACKEND, chaos: { latencyMs: 9 } })).last()).toMatchObject({
      message: "GET /7 → 200 em 12 ms, 4213 B, por localhost:3000, com 9 ms de latência simulada",
      fields: { chaosLatencyMs: 9 },
    });
  });

  it("diz que a falha foi simulada pelo chaos", () => {
    expect(logged(finished({ chaos: { fault: "cut" } })).last()).toMatchObject({
      message: "GET /7 → 200 em 12 ms, 4213 B, falha simulada (cut)",
      fields: { chaosFault: "cut" },
    });
  });

  it("avisa o erro, com o tipo e o salto em que aconteceu", () => {
    const line = logged(finished(BAD_GATEWAY)).last();

    expect(line).toMatchObject({
      level: "warn",
      message: "GET /7 → 502 connection_refused (frevo-backend) em 12 ms, 4213 B",
      fields: { error: PROXY_ERROR.CONNECTION_REFUSED, hop: FAILED_HOP.FREVO_BACKEND },
    });
  });

  it.each([400, 404, 500])("avisa a resposta %i, mesmo sem um erro do proxy", (status) => {
    expect(logged(finished({ response: { ...finished().response, status } })).last().level).toBe("warn");
  });

  it("avisa a troca que falhou depois de um status de sucesso, como um corpo interrompido", () => {
    const error = { type: PROXY_ERROR.HTTP_RESPONSE_INCOMPLETE, origin: RESPONSE_ORIGIN.BACKEND, hop: FAILED_HOP.RESPONSE_BODY, status: 200 };

    expect(logged(finished({ error })).last().level).toBe("warn");
  });

  it("informa, sem avisar, a resposta 399", () => {
    expect(logged(finished({ response: { ...finished().response, status: 399 } })).last().level).toBe("info");
  });

  it("escreve a recusa com a primeira linha que chegou, entre aspas, no lugar do método e do alvo", () => {
    const { request, ...withoutRequest } = finished();
    const refusal = { ...withoutRequest, received: { firstLine: "LIXO", bytes: 8 } };

    expect(logged(refusal).last()).toMatchObject({ message: '"LIXO" → 200 em 12 ms, 4213 B', fields: { firstLine: "LIXO", method: undefined } });
  });

  it("descreve os bytes de cada sentido de um túnel e quem o fechou", () => {
    const tunnel = { bytesToBackend: 120, bytesToClient: 300, closedBy: TUNNEL_CLOSER.CLIENT };
    const event = finished({
      backend: BACKEND,
      response: { ...finished().response, status: 101 },
      outcome: { completion: COMPLETION.COMPLETE, bodyBytes: 0, tunnel },
    });

    expect(logged(event).last().message).toBe("GET /7 → 101 em 12 ms, túnel com 120 B ao backend e 300 B ao cliente, fechado pelo cliente, por localhost:3000");
  });
});
