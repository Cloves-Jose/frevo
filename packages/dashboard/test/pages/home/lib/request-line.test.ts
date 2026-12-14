import { describe, expect, it } from "vitest";

import { requestLineOf } from "../../../../src/pages/home/lib/request-line";
import { buildExchange } from "../../../support/traffic-snapshot";

describe("requestLineOf", () => {
  it("mostra o método e o alvo da requisição", () => {
    expect(requestLineOf(buildExchange("users"))).toBe("GET /users");
  });

  it("mostra a primeira linha como chegou quando a conexão recusou a requisição", () => {
    const { request: _absent, ...refused } = buildExchange("1");

    expect(requestLineOf({ ...refused, received: { firstLine: "isto não é HTTP", bytes: 19 } })).toBe("isto não é HTTP");
  });
});
