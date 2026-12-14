import { FAILED_HOP, PROXY_ERROR, RESPONSE_ORIGIN, type ExchangeError } from "@frevo/events";
import { describe, expect, it } from "vitest";

import { findLastFailure } from "../../../../src/pages/home/lib/last-failure";
import { buildExchange } from "../../../support/traffic-snapshot";

const BAD_GATEWAY: ExchangeError = {
  type: PROXY_ERROR.CONNECTION_REFUSED,
  origin: RESPONSE_ORIGIN.PROXY,
  hop: FAILED_HOP.FREVO_BACKEND,
  status: 502,
};

describe("findLastFailure", () => {
  it("escolhe a troca mais recente que falhou, e não a mais recente de todas", () => {
    const exchanges = [
      { ...buildExchange("1"), error: BAD_GATEWAY },
      { ...buildExchange("2"), error: BAD_GATEWAY },
      buildExchange("3"),
    ];

    expect(findLastFailure(exchanges)?.id).toBe("2");
  });

  it("não acha nada quando nenhuma troca falhou", () => {
    expect(findLastFailure([buildExchange("1")])).toBeUndefined();
  });
});
