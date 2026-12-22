import { describe, expect, it } from "vitest";

import { countUnseen, idsOf, newestFirst, NOTHING_HIDDEN, withoutHidden } from "../../../../src/pages/traffic/model/live-list";
import { buildExchange } from "../../../support/traffic-snapshot";

const EXCHANGES = ["1", "2", "3"].map((id) => buildExchange(id));

describe("withoutHidden", () => {
  it("tira as trocas escondidas, na mesma ordem", () => {
    expect(withoutHidden(EXCHANGES, new Set(["2"])).map(({ id }) => id)).toEqual(["1", "3"]);
  });

  it("devolve a mesma lista quando nada foi escondido", () => {
    expect(withoutHidden(EXCHANGES, NOTHING_HIDDEN)).toBe(EXCHANGES);
  });
});

describe("newestFirst", () => {
  it("põe as trocas mais novas primeiro, sem mudar a lista recebida", () => {
    expect([newestFirst(EXCHANGES).map(({ id }) => id), EXCHANGES.map(({ id }) => id)]).toEqual([
      ["3", "2", "1"],
      ["1", "2", "3"],
    ]);
  });
});

describe("countUnseen", () => {
  it("conta as trocas que não estão em nenhum dos grupos vistos", () => {
    expect(countUnseen(EXCHANGES, new Set(["1"]), new Set(["3"]))).toBe(1);
  });
});

describe("idsOf", () => {
  it("junta os ids de várias listas", () => {
    expect([...idsOf(EXCHANGES.slice(0, 1), EXCHANGES.slice(2))]).toEqual(["1", "3"]);
  });
});
