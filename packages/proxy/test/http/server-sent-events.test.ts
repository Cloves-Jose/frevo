import { describe, expect, it } from "vitest";
import { serializeServerSentEvent } from "../../src/http/server-sent-events.js";

describe("serializeServerSentEvent", () => {
  it("escreve o id, o nome e o dado, terminados por uma linha vazia", () => {
    expect(serializeServerSentEvent({ id: "7", event: "exchange", data: '{"a":1}' })).toBe('id: 7\nevent: exchange\ndata: {"a":1}\n\n');
  });

  it("divide um dado com várias linhas em várias linhas data", () => {
    expect(serializeServerSentEvent({ id: "1", event: "nota", data: "um\ndois" })).toBe("id: 1\nevent: nota\ndata: um\ndata: dois\n\n");
  });

  it("sem id, escreve só o nome e o dado, sem mudar o id que o navegador guarda", () => {
    expect(serializeServerSentEvent({ event: "metrics", data: "{}" })).toBe("event: metrics\ndata: {}\n\n");
  });
});
