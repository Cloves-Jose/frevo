import { FAILED_HOP, PROXY_ERROR, RESPONSE_ORIGIN } from "@frevo/events";
import { describe, expect, it } from "vitest";

import {
  filterExchanges,
  hasActiveFilter,
  NO_FILTERS,
  ORIGIN_FILTER,
  STATUS_FILTER,
} from "../../../../src/pages/traffic/model/exchange-filters";
import { buildExchange } from "../../../support/traffic-snapshot";

const OK = buildExchange("ok");
const CUT = {
  ...buildExchange("cut"),
  error: { type: PROXY_ERROR.CONNECTION_TERMINATED, origin: RESPONSE_ORIGIN.PROXY, hop: FAILED_HOP.RESPONSE_BODY, status: 200 },
};
const { request: _absent, ...WITHOUT_REQUEST } = buildExchange("refused");
const REFUSED = {
  ...WITHOUT_REQUEST,
  received: { firstLine: "isto não é HTTP", bytes: 19 },
  response: { ...WITHOUT_REQUEST.response, status: 400, origin: RESPONSE_ORIGIN.CONNECTION },
};

function idsAfter(filters: Partial<typeof NO_FILTERS>): string[] {
  return filterExchanges([OK, CUT, REFUSED], { ...NO_FILTERS, ...filters }).map(({ id }) => id);
}

describe("filterExchanges", () => {
  it("devolve a mesma lista sem filtros", () => {
    const exchanges = [OK, CUT];

    expect(filterExchanges(exchanges, NO_FILTERS)).toBe(exchanges);
  });

  it("separa as falhas que o frevo detectou, mesmo com status 200", () => {
    expect(idsAfter({ status: STATUS_FILTER.FAILED })).toEqual(["cut"]);
  });

  it("filtra pela classe do status", () => {
    expect(idsAfter({ status: STATUS_FILTER.CLIENT_ERROR })).toEqual(["refused"]);
  });

  it("junta o backend e as rotas da aplicação como o seu código", () => {
    const application = { ...OK, id: "app", response: { ...OK.response, origin: RESPONSE_ORIGIN.APPLICATION } };

    expect(filterExchanges([OK, application, REFUSED], { ...NO_FILTERS, origin: ORIGIN_FILTER.YOUR_CODE }).map(({ id }) => id)).toEqual([
      "ok",
      "app",
    ]);
  });

  it("deixa de fora pelo método a recusa, que não tem método", () => {
    expect(idsAfter({ method: "GET" })).toEqual(["ok", "cut"]);
  });
});

describe("hasActiveFilter", () => {
  it("não vê filtro quando nada foi escolhido", () => {
    expect(hasActiveFilter(NO_FILTERS)).toBe(false);
  });

  it("vê a busca e cada escolha", () => {
    expect([{ search: "/api" }, { backend: "localhost:3000" }].map((filters) => hasActiveFilter({ ...NO_FILTERS, ...filters }))).toEqual([
      true,
      true,
    ]);
  });
});
