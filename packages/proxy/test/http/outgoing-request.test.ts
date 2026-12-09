import { describe, expect, it } from "vitest";
import { CRLF, HEAD_TERMINATOR } from "../../src/http/constants.js";
import { serializeRequest, type OutgoingRequest } from "../../src/http/outgoing-request.js";
import { parseRequest } from "../../src/http/request.js";
import { expectComplete } from "../support/parse-result.js";

const GET_ROOT: OutgoingRequest = { method: "GET", target: "/", headers: new Map([["host", "localhost"]]), body: Buffer.alloc(0) };

describe("serializeRequest", () => {
  it("monta request line, cabeçalhos e a linha vazia", () => {
    expect(serializeRequest(GET_ROOT).toString()).toBe(["GET / HTTP/1.1", "host: localhost"].join(CRLF) + HEAD_TERMINATOR);
  });

  it("anuncia o tamanho do corpo e o envia depois da cabeça", () => {
    const raw = serializeRequest({ ...GET_ROOT, method: "POST", body: Buffer.from("frevo") }).toString();

    expect(raw).toContain(`content-length: 5${HEAD_TERMINATOR}frevo`);
  });

  it("anuncia Content-Length: 0 num POST sem corpo", () => {
    expect(serializeRequest({ ...GET_ROOT, method: "POST" }).toString()).toContain("content-length: 0");
  });

  it("não anuncia tamanho num GET sem corpo", () => {
    expect(serializeRequest(GET_ROOT).toString()).not.toContain("content-length");
  });

  it.each([
    { header: "content-length", forged: "999" },
    { header: "transfer-encoding", forged: "chunked" },
  ])("não repassa o $header recebido de quem chama", ({ header, forged }) => {
    const request = { ...GET_ROOT, headers: new Map([["host", "localhost"], [header, forged]]) };

    expect(serializeRequest(request).toString()).not.toContain(`${header}: ${forged}`);
  });

  it("preserva os bytes de um valor de cabeçalho fora do ASCII", () => {
    const value = Buffer.from("relatório.pdf").toString("latin1");
    const raw = serializeRequest({ ...GET_ROOT, headers: new Map([["host", "localhost"], ["x-arquivo", value]]) });

    expect(raw.includes(Buffer.from("relatório.pdf"))).toBe(true);
  });

  it("produz uma requisição que o próprio parser do frevo aceita", () => {
    const raw = serializeRequest({ ...GET_ROOT, method: "PUT", target: "/itens/1?x=1", body: Buffer.from("{}") });

    expect(expectComplete(parseRequest(raw)).request).toMatchObject({ method: "PUT", target: "/itens/1?x=1", body: Buffer.from("{}") });
  });
});
