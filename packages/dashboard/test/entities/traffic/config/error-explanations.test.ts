import { FAILED_HOP, PROXY_ERROR, RESPONSE_ORIGIN, SIMULATED_FAULT, type ExchangeError } from "@frevo/events";
import { describe, expect, it } from "vitest";

import { explainError } from "../../../../src/entities/traffic";
import { LOCALE } from "../../../../src/shared/i18n";

function errorOf(error: Partial<ExchangeError>): ExchangeError {
  return { type: PROXY_ERROR.CONNECTION_REFUSED, origin: RESPONSE_ORIGIN.PROXY, hop: FAILED_HOP.FREVO_BACKEND, status: 502, ...error };
}

describe("explainError", () => {
  it("explica pelo tipo quando o status não diz o caso", () => {
    expect(explainError({ error: errorOf({}) }, LOCALE.PT_BR).whatHappened).toContain("recusou a conexão");
  });

  it("explica um 503 como nenhum backend de pé, mesmo com o tipo da última falha", () => {
    expect(explainError({ error: errorOf({ status: 503 }) }, LOCALE.PT_BR).whatHappened).toContain("Nenhum backend estava de pé");
  });

  it("explica cada recusa da conexão pelo status, já que o tipo é o mesmo", () => {
    const refusal = { type: PROXY_ERROR.HTTP_REQUEST_ERROR, origin: RESPONSE_ORIGIN.CONNECTION, hop: FAILED_HOP.CLIENT_FREVO };

    expect(explainError({ error: errorOf({ ...refusal, status: 431 }) }, LOCALE.PT_BR).whatHappened).toContain("cabeçalhos da requisição");
  });

  it("explica pelo tipo uma resposta que falhou no meio do corpo, com o status que já tinha saído", () => {
    const interrupted = errorOf({ type: PROXY_ERROR.HTTP_RESPONSE_INCOMPLETE, origin: RESPONSE_ORIGIN.BACKEND, hop: FAILED_HOP.RESPONSE_BODY, status: 200 });

    expect(explainError({ error: interrupted }, LOCALE.PT_BR).whatHappened).toContain("parou antes do fim");
  });
});

describe("explainError com o chaos ligado", () => {
  it.each(Object.values(SIMULATED_FAULT))("diz que a falha %s foi simulada, e não manda procurar no log do backend", (fault) => {
    const explanation = explainError({ error: errorOf({ type: PROXY_ERROR.CONNECTION_TERMINATED }), chaos: { fault } }, LOCALE.PT_BR);

    expect(explanation.verdict).toContain("Simulado pelo frevo");
    expect(explanation.loggedByBackend).toBeUndefined();
  });

  it("explica como sempre uma falha verdadeira numa troca que só teve latência simulada", () => {
    expect(explainError({ error: errorOf({}), chaos: { latencyMs: 200 } }, LOCALE.PT_BR).verdict).toBe("Gerado pelo proxy, não pelo seu código");
  });
});

describe("a página de referência", () => {
  it("leva à página do status no MDN", () => {
    expect(explainError({ error: errorOf({}) }, LOCALE.PT_BR).referenceUrl).toBe("https://developer.mozilla.org/pt-BR/docs/Web/HTTP/Reference/Status/502");
  });
});
