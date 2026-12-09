import { describe, expect, it } from "vitest";
import { decodeForMessage } from "../../src/http/received-text.js";

describe("decodeForMessage", () => {
  it("devolve os acentos de um texto enviado em UTF-8 e lido em latin1", () => {
    expect(decodeForMessage(Buffer.from("ação").toString("latin1"))).toBe("ação");
  });

  it("mantém o texto ASCII como está", () => {
    expect(decodeForMessage("GET / HTTP/1.1")).toBe("GET / HTTP/1.1");
  });

  it("troca por � um byte que não forma UTF-8 válido", () => {
    expect(decodeForMessage(Buffer.from([0x61, 0xff]).toString("latin1"))).toBe("a�");
  });
});
