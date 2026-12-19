import { CONNECTION_USE, FAILED_HOP, FREVO_ERROR, PROXY_ERROR, RESPONSE_ORIGIN, type ExchangeError, type FailedExchange } from "@frevo/events";
import { describe, expect, it } from "vitest";

import { backendLabelOf, failedPartOf, PATH_PART } from "../../../../src/entities/traffic/lib/failure-path";
import { LOCALE } from "../../../../src/shared/i18n";
import { buildExchange } from "../../../support/traffic-snapshot";

function failedWith(error: Partial<ExchangeError>): FailedExchange {
  const { backend: _none, ...exchange } = buildExchange("1");
  return {
    ...exchange,
    error: { type: PROXY_ERROR.CONNECTION_REFUSED, origin: RESPONSE_ORIGIN.PROXY, hop: FAILED_HOP.FREVO_BACKEND, status: 502, ...error },
  };
}

describe("failedPartOf", () => {
  it("marca a ligação com o cliente numa recusa da conexão", () => {
    expect(failedPartOf(failedWith({ hop: FAILED_HOP.CLIENT_FREVO, origin: RESPONSE_ORIGIN.CONNECTION }))).toBe(PATH_PART.CLIENT_LINK);
  });

  it("marca o próprio frevo numa decisão dele", () => {
    expect(failedPartOf(failedWith({ hop: FAILED_HOP.FREVO, type: PROXY_ERROR.HTTP_REQUEST_DENIED }))).toBe(PATH_PART.FREVO);
  });

  it("marca a ligação com o backend numa falha da conversa com ele", () => {
    expect(failedPartOf(failedWith({ hop: FAILED_HOP.FREVO_BACKEND }))).toBe(PATH_PART.BACKEND_LINK);
  });

  it("no meio do corpo, marca quem o produzia: o backend ou o frevo", () => {
    const fromBackend = failedWith({ hop: FAILED_HOP.RESPONSE_BODY, origin: RESPONSE_ORIGIN.BACKEND });
    const fromApplication = failedWith({ hop: FAILED_HOP.RESPONSE_BODY, origin: RESPONSE_ORIGIN.APPLICATION, type: FREVO_ERROR.INTERNAL_ERROR });

    expect([failedPartOf(fromBackend), failedPartOf(fromApplication)]).toEqual([PATH_PART.BACKEND_LINK, PATH_PART.FREVO]);
  });
});

describe("backendLabelOf", () => {
  it("usa o backend da última tentativa quando nenhum respondeu", () => {
    const exchange = { ...failedWith({}), attempts: [{ backend: "localhost:3000", outcome: PROXY_ERROR.CONNECTION_REFUSED, connection: CONNECTION_USE.NEW }] };

    expect(backendLabelOf(exchange, LOCALE.PT_BR)).toBe("backend localhost:3000");
  });

  it("mostra um backend sem endereço quando a falha foi com ele, mas nenhuma tentativa chegou a sair", () => {
    expect(backendLabelOf(failedWith({ type: PROXY_ERROR.DESTINATION_UNAVAILABLE, status: 503 }), LOCALE.PT_BR)).toBe("backend");
  });

  it("deixa o backend de fora quando a requisição não chegou a ir até ele", () => {
    expect(backendLabelOf(failedWith({ hop: FAILED_HOP.FREVO, type: PROXY_ERROR.HTTP_REQUEST_DENIED }), LOCALE.PT_BR)).toBeUndefined();
  });
});
