import { describe, expect, it } from "vitest";

import { receivedTargetOf, requestLineOf, requestTargetOf } from "../../../../src/entities/traffic";
import { LOCALE } from "../../../../src/shared/i18n";
import { buildExchange } from "../../../support/traffic-snapshot";

describe("requestLineOf", () => {
  it("mostra o método e o alvo da requisição", () => {
    expect(requestLineOf(buildExchange("users"), LOCALE.PT_BR)).toBe("GET /users");
  });

  it("mostra a primeira linha como chegou quando a conexão recusou a requisição", () => {
    const { request: _absent, ...refused } = buildExchange("1");

    expect(requestLineOf({ ...refused, received: { firstLine: "isto não é HTTP", bytes: 19 } }, LOCALE.PT_BR)).toBe("isto não é HTTP");
  });
});

describe("requestTargetOf", () => {
  it("mostra o alvo como o cliente pediu", () => {
    expect(requestTargetOf(buildExchange("users"), LOCALE.PT_BR)).toBe("/users");
  });

  it("mostra a primeira linha inteira numa recusa da conexão", () => {
    const { request: _absent, ...refused } = buildExchange("1");

    expect(requestTargetOf({ ...refused, received: { firstLine: "isto não é HTTP", bytes: 19 } }, LOCALE.PT_BR)).toBe("isto não é HTTP");
  });
});

describe("uma requisição da qual nada chegou", () => {
  const { request: _absent, ...refused } = buildExchange("1");
  const empty = { ...refused, received: { firstLine: "", bytes: 0 } };

  it("ganha um aviso no idioma do painel", () => {
    expect(requestTargetOf(empty, LOCALE.PT_BR)).toBe("(requisição vazia)");
    expect(requestTargetOf(empty, LOCALE.EN)).toBe("(empty request)");
  });

  it("é vazia para a busca, que só lê o que o cliente enviou", () => {
    expect(receivedTargetOf(empty)).toBe("");
  });
});
