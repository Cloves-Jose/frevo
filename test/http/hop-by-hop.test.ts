import { describe, expect, it } from "vitest";
import { selectEndToEndFields } from "../../src/http/hop-by-hop.js";

describe("selectEndToEndFields", () => {
  it("mantém os campos de ponta a ponta", () => {
    const headers = new Map([["accept", "text/html"], ["cookie", "sessao=1"]]);

    expect(selectEndToEndFields(headers)).toEqual(headers);
  });

  it.each(["connection", "proxy-connection", "keep-alive", "te", "transfer-encoding", "upgrade"])("remove o campo de salto %s", (name) => {
    const headers = new Map([[name, "valor"], ["accept", "text/html"]]);

    expect([...selectEndToEndFields(headers).keys()]).toEqual(["accept"]);
  });

  it("remove os campos que o Connection lista, sem diferenciar maiúsculas", () => {
    const headers = new Map([["connection", "X-Rastreio, close"], ["x-rastreio", "abc"], ["accept", "text/html"]]);

    expect([...selectEndToEndFields(headers).keys()]).toEqual(["accept"]);
  });

  it("lê o Connection de um campo com vários valores", () => {
    const headers = new Map([["connection", ["x-a", "x-b"]], ["x-a", ["1"]], ["x-b", ["2"]], ["vary", ["Accept"]]]);

    expect([...selectEndToEndFields(headers).keys()]).toEqual(["vary"]);
  });

  it("não altera o mapa recebido", () => {
    const headers = new Map([["connection", "close"]]);
    selectEndToEndFields(headers);

    expect(headers.has("connection")).toBe(true);
  });
});
