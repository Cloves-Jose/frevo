import { describe, expect, it } from "vitest";

import { NO_FILTERS } from "../../../../src/pages/traffic/model/exchange-filters";
import { FILTER_PARAM, readFilters, withFilter, withoutFilters } from "../../../../src/pages/traffic/model/filter-params";

const CHOICES = { methods: ["GET", "POST"], backends: ["localhost:3000"] };

describe("readFilters", () => {
  it("lê cada filtro da URL", () => {
    const params = new URLSearchParams("status=4xx&origin=proxy&method=POST&backend=localhost:3000&q=orders");

    expect(readFilters(params, CHOICES)).toEqual({
      status: "4xx",
      origin: "proxy",
      method: "POST",
      backend: "localhost:3000",
      search: "orders",
    });
  });

  it("ignora os valores que não conhece", () => {
    const params = new URLSearchParams("status=999&origin=dns&method=TRACE&backend=localhost:9999");

    expect(readFilters(params, CHOICES)).toEqual(NO_FILTERS);
  });
});

describe("withFilter", () => {
  it("troca um filtro e mantém os outros parâmetros", () => {
    expect(withFilter(new URLSearchParams("q=orders"), FILTER_PARAM.STATUS, "5xx").toString()).toBe("q=orders&status=5xx");
  });

  it("tira o parâmetro do filtro sem valor", () => {
    expect(withFilter(new URLSearchParams("status=5xx"), FILTER_PARAM.STATUS, "").toString()).toBe("");
  });

  it("não altera os parâmetros recebidos", () => {
    const params = new URLSearchParams("status=5xx");

    withFilter(params, FILTER_PARAM.STATUS, undefined);

    expect(params.toString()).toBe("status=5xx");
  });
});

describe("withoutFilters", () => {
  it("tira só os parâmetros dos filtros", () => {
    expect(withoutFilters(new URLSearchParams("status=5xx&q=orders&outro=1")).toString()).toBe("outro=1");
  });
});
