import { describe, expect, it } from "vitest";
import { MAX_BODY_BYTES, MAX_HEAD_BYTES, MAX_RESPONSE_BODY_BYTES } from "../../src/http/limits.js";

const KIBIBYTE = 1024;
const MEBIBYTE = 1024 * KIBIBYTE;

// Os outros testes usam os limites exportados; aqui eles são fixados, para que uma mudança de valor seja uma decisão consciente.
describe("limites de tamanho da mensagem", () => {
  it("aceita uma cabeça de até 16 KiB", () => {
    expect(MAX_HEAD_BYTES).toBe(16 * KIBIBYTE);
  });

  it("aceita um corpo de até 1 MiB", () => {
    expect(MAX_BODY_BYTES).toBe(MEBIBYTE);
  });

  it("aceita do backend uma resposta com corpo de até 64 MiB", () => {
    expect(MAX_RESPONSE_BODY_BYTES).toBe(64 * MEBIBYTE);
  });
});
