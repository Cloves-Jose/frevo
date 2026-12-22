import type { RecordedRequest } from "@frevo/events";
import { describe, expect, it } from "vitest";

import { changeReasonOf } from "../../../../src/pages/exchange/config/header-changes";
import { compareHeaders, HEADER_CHANGE, rewrittenTargetOf, type ComparedHeader } from "../../../../src/pages/exchange/lib/header-comparison";
import { LOCALE } from "../../../../src/shared/i18n";

const REQUEST: RecordedRequest = { method: "GET", target: "/api/users", version: "HTTP/1.1", headers: [], bodyBytes: 0, replayable: true };

function compareOne(received: string | undefined, forwarded: string | undefined, name = "x-test"): ComparedHeader | undefined {
  const listOf = (value: string | undefined) => (value === undefined ? [] : [[name, value] as const]);
  return compareHeaders(listOf(received), listOf(forwarded))[0];
}

function reasonFor(name: string, received: string | undefined, forwarded: string | undefined) {
  const compared = compareOne(received, forwarded, name);
  return compared && changeReasonOf(compared, LOCALE.PT_BR);
}

describe("compareHeaders", () => {
  it.each([
    { received: "a", forwarded: "a", change: HEADER_CHANGE.SAME },
    { received: "a", forwarded: "b", change: HEADER_CHANGE.CHANGED },
    { received: undefined, forwarded: "b", change: HEADER_CHANGE.ADDED },
    { received: "a", forwarded: undefined, change: HEADER_CHANGE.REMOVED },
    { received: "", forwarded: undefined, change: HEADER_CHANGE.REMOVED },
  ])("de $received para $forwarded, o cabeçalho conta como $change", ({ received, forwarded, change }) => {
    expect(compareOne(received, forwarded)?.change).toBe(change);
  });

  it("segue a ordem do cliente, e deixa no fim os que o frevo acrescentou", () => {
    const received = [["host", "a"], ["te", "trailers"], ["accept", "*/*"]] as const;
    const forwarded = [["x-forwarded-for", "127.0.0.1"], ["accept", "*/*"], ["host", "a"]] as const;

    expect(compareHeaders(received, forwarded).map(({ name }) => name)).toEqual(["host", "te", "accept", "x-forwarded-for"]);
  });
});

describe("changeReasonOf", () => {
  it("explica um campo de salto removido, com o link para a norma", () => {
    expect(reasonFor("keep-alive", "timeout=5", undefined)).toMatchObject({
      text: "campo de salto",
      referenceUrl: expect.stringContaining("rfc9110"),
    });
  });

  it("não chama de campo de salto o Expect nem um X-Forwarded-* descartado", () => {
    expect(reasonFor("expect", "100-continue", undefined)?.text).toBe("o frevo já leu o corpo inteiro");
    expect(reasonFor("x-forwarded-prefix", "/forjado", undefined)?.text).toBe("o valor do cliente é descartado");
  });

  it("distingue o endereço acrescentado do que entrou no fim de uma lista que já existia", () => {
    expect(reasonFor("x-forwarded-for", undefined, "127.0.0.1")?.text).toBe("endereço do cliente");
    expect(reasonFor("x-forwarded-for", "10.0.0.1", "10.0.0.1, 127.0.0.1")?.text).toBe("endereço do cliente no fim da lista");
  });

  it("não inventa um motivo para o cabeçalho que passou igual", () => {
    expect(reasonFor("accept", "*/*", "*/*")).toBeUndefined();
  });
});

describe("rewrittenTargetOf", () => {
  it("dá o caminho que o backend recebeu, quando ele mudou", () => {
    expect(rewrittenTargetOf({ ...REQUEST, forwarded: { target: "/users", headers: [] } })).toBe("/users");
  });

  it("não diz nada quando o caminho seguiu igual, ou quando nada foi enviado", () => {
    expect(rewrittenTargetOf({ ...REQUEST, forwarded: { target: REQUEST.target, headers: [] } })).toBeUndefined();
    expect(rewrittenTargetOf(REQUEST)).toBeUndefined();
  });
});
