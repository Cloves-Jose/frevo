import type { RecordedRequest } from "@frevo/events";
import { describe, expect, it } from "vitest";

import { buildCurlCommand, type HeaderMask } from "../../../../src/pages/exchange/lib/curl-command";

const nothingHidden: HeaderMask = { isHidden: () => false, placeholder: "<oculto>" };

function requestWith(overrides: Partial<RecordedRequest> = {}): RecordedRequest {
  return { method: "GET", target: "/orders", version: "HTTP/1.1", headers: [["host", "localhost:8080"]], bodyBytes: 0, replayable: true, ...overrides };
}

describe("buildCurlCommand", () => {
  it("monta a URL com o host pedido, sem repetir o GET", () => {
    expect(buildCurlCommand(requestWith(), nothingHidden)).toBe("curl --globoff \\\n  'http://localhost:8080/orders'");
  });

  it("diz o método e os cabeçalhos do cliente", () => {
    const command = buildCurlCommand(requestWith({ method: "POST", headers: [["accept", "*/*"]] }), nothingHidden);

    expect(command).toContain("-X 'POST'");
    expect(command).toContain("-H 'accept: */*'");
  });

  it("usa --head para um HEAD, que com -X ficaria esperando o corpo", () => {
    const command = buildCurlCommand(requestWith({ method: "HEAD" }), nothingHidden);

    expect(command).toContain("--head");
    expect(command).not.toContain("-X");
  });

  it("deixa de fora os cabeçalhos que o próprio curl escreve", () => {
    const headers = [["host", "a"], ["content-length", "12"], ["connection", "keep-alive"], ["transfer-encoding", "chunked"]] as const;

    expect(buildCurlCommand(requestWith({ headers }), nothingHidden)).not.toContain("-H");
  });

  it("não leva o valor de um cabeçalho oculto", () => {
    const headers = [["authorization", "Bearer segredo"]] as const;

    const command = buildCurlCommand(requestWith({ headers }), { ...nothingHidden, isHidden: (name) => name === "authorization" });

    expect(command).toContain("-H 'authorization: <oculto>'");
    expect(command).not.toContain("segredo");
  });

  it("escapa as aspas simples, para o shell não executar o que o cliente enviou", () => {
    const headers = [["x-nota", "a'; rm -rf ~; '"]] as const;

    expect(buildCurlCommand(requestWith({ headers }), nothingHidden)).toContain(String.raw`-H 'x-nota: a'\''; rm -rf ~; '\'''`);
  });

  it("envia vazio o cabeçalho que chegou vazio, em vez de tirá-lo", () => {
    expect(buildCurlCommand(requestWith({ headers: [["x-vazio", ""]] }), nothingHidden)).toContain("-H 'x-vazio;'");
  });

  it("aponta para o endereço do frevo quando o cliente não enviou o Host", () => {
    expect(buildCurlCommand(requestWith({ headers: [] }), nothingHidden)).toContain("'http://localhost:8080/orders'");
  });
});
