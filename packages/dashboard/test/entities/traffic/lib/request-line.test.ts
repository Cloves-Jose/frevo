import { describe, expect, it } from "vitest";

import { requestLineOf, requestTargetOf } from "../../../../src/entities/traffic";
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

describe("requestTargetOf", () => {
  it("mostra o alvo como o cliente pediu", () => {
    expect(requestTargetOf(buildExchange("users"))).toBe("/users");
  });

  it("mostra a primeira linha inteira numa recusa da conexão", () => {
    const { request: _absent, ...refused } = buildExchange("1");

    expect(requestTargetOf({ ...refused, received: { firstLine: "isto não é HTTP", bytes: 19 } })).toBe("isto não é HTTP");
  });
});
