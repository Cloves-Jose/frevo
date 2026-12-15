import { FAILED_HOP, PROXY_ERROR, RESPONSE_ORIGIN, type ExchangeError } from "@frevo/events";
import { describe, expect, it } from "vitest";

import { explainError, referenceUrlOf } from "../../../../src/entities/traffic";

function errorOf(error: Partial<ExchangeError>): ExchangeError {
  return { type: PROXY_ERROR.CONNECTION_REFUSED, origin: RESPONSE_ORIGIN.PROXY, hop: FAILED_HOP.FREVO_BACKEND, status: 502, ...error };
}

describe("explainError", () => {
  it("explica pelo tipo quando o status não diz o caso", () => {
    expect(explainError(errorOf({})).whatHappened).toContain("recusou a conexão");
  });

  it("explica um 503 como nenhum backend de pé, mesmo com o tipo da última falha", () => {
    expect(explainError(errorOf({ status: 503 })).whatHappened).toContain("Nenhum backend estava de pé");
  });

  it("explica cada recusa da conexão pelo status, já que o tipo é o mesmo", () => {
    const refusal = { type: PROXY_ERROR.HTTP_REQUEST_ERROR, origin: RESPONSE_ORIGIN.CONNECTION, hop: FAILED_HOP.CLIENT_FREVO };

    expect(explainError(errorOf({ ...refusal, status: 431 })).whatHappened).toContain("cabeçalhos da requisição");
  });

  it("explica pelo tipo uma resposta que falhou no meio do corpo, com o status que já tinha saído", () => {
    const interrupted = errorOf({ type: PROXY_ERROR.HTTP_RESPONSE_INCOMPLETE, origin: RESPONSE_ORIGIN.BACKEND, hop: FAILED_HOP.RESPONSE_BODY, status: 200 });

    expect(explainError(interrupted).whatHappened).toContain("parou antes do fim");
  });
});

describe("referenceUrlOf", () => {
  it("leva à página do status no MDN", () => {
    expect(referenceUrlOf(explainError(errorOf({})))).toBe("https://developer.mozilla.org/pt-BR/docs/Web/HTTP/Status/502");
  });
});
