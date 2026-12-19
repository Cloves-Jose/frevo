import { CONNECTION_USE, ATTEMPT_RESPONDED, COMPLETION, FAILED_HOP, PROXY_ERROR, RESPONSE_ORIGIN, type Completion, type ExchangeErrorType, type FailedExchange } from "@frevo/events";
import { describe, expect, it } from "vitest";

import { outcomeLabelOf } from "../../../../src/pages/exchange/config/attempt-outcomes";
import { failureNoteOf } from "../../../../src/pages/exchange/config/failure-notes";
import { statusAppearanceOf, statusNoteOf } from "../../../../src/pages/exchange/config/status-notes";
import { LOCALE } from "../../../../src/shared/i18n";
import { STATUS_CLASS } from "../../../../src/shared/lib";
import { buildExchange, buildFailedExchange } from "../../../support/traffic-snapshot";

const TIMEOUTS = { connectMs: 5_000, responseMs: 30_000 };

function failedWith(type: ExchangeErrorType): FailedExchange {
  const failed = buildFailedExchange("1");
  return { ...failed, attempts: [{ backend: "localhost:3000", outcome: ATTEMPT_RESPONDED, connection: CONNECTION_USE.NEW }], error: { ...failed.error, type } };
}

describe("failureNoteOf", () => {
  it("diz que a conexão fechada não foi um timeout, com o prazo que estava valendo", () => {
    expect(failureNoteOf(failedWith(PROXY_ERROR.CONNECTION_TERMINATED), TIMEOUTS, LOCALE.PT_BR)).toContain("não por timeout: o prazo de resposta é de 30 s");
  });

  it("diz qual dos dois prazos venceu", () => {
    expect(failureNoteOf(failedWith(PROXY_ERROR.CONNECTION_TIMEOUT), TIMEOUTS, LOCALE.PT_BR)).toContain("prazo de conexão, de 5 s");
    expect(failureNoteOf(failedWith(PROXY_ERROR.HTTP_RESPONSE_TIMEOUT), TIMEOUTS, LOCALE.PT_BR)).toContain("prazo de resposta, de 30 s");
  });

  it("não cita o prazo de resposta na falha do corpo, que não tem prazo", () => {
    const cut = failedWith(PROXY_ERROR.HTTP_RESPONSE_INCOMPLETE);

    expect(failureNoteOf({ ...cut, error: { ...cut.error, hop: FAILED_HOP.RESPONSE_BODY } }, TIMEOUTS, LOCALE.PT_BR)).toBe(
      "O backend fechou a conexão no meio do corpo: não foi um timeout.",
    );
  });

  it("diz que a falha simulada não mudou os tempos do backend", () => {
    expect(failureNoteOf({ ...failedWith(PROXY_ERROR.CONNECTION_TERMINATED), chaos: { fault: "drop" } }, TIMEOUTS, LOCALE.PT_BR)).toContain("foi simulada");
  });

  it("não fala de espera no 503, que leva o tipo de uma falha de outra troca", () => {
    expect(failureNoteOf(buildFailedExchange("1"), TIMEOUTS, LOCALE.PT_BR)).toBeUndefined();
  });

  it("não diz nada sobre uma troca sem falha", () => {
    expect(failureNoteOf({ ...buildExchange("1"), attempts: failedWith(PROXY_ERROR.DNS_ERROR).attempts }, TIMEOUTS, LOCALE.PT_BR)).toBeUndefined();
  });
});

describe("statusNoteOf", () => {
  it("diz quando a resposta foi gerada pelo proxy", () => {
    const exchange = buildExchange("1");

    expect(statusNoteOf({ ...exchange, response: { ...exchange.response, origin: RESPONSE_ORIGIN.PROXY } }, LOCALE.PT_BR)).toBe("gerado pelo proxy");
  });

  it("avisa do corpo interrompido mesmo num 200 do backend", () => {
    expect(statusNoteOf({ ...buildExchange("1"), outcome: { completion: COMPLETION.INTERRUPTED, bodyBytes: 3 } }, LOCALE.PT_BR)).toBe("interrompida");
  });

  it("não acrescenta nada à resposta inteira do backend", () => {
    expect(statusNoteOf({ ...buildExchange("1"), outcome: { completion: COMPLETION.COMPLETE, bodyBytes: 3 } }, LOCALE.PT_BR)).toBeUndefined();
  });
});

describe("statusAppearanceOf", () => {
  it("mostra como falha o 200 que parou no meio, e como sucesso o que chegou inteiro", () => {
    const endingIn = (completion: Completion) => statusAppearanceOf({ ...buildExchange("1"), outcome: { completion, bodyBytes: 3 } });

    expect(endingIn(COMPLETION.INTERRUPTED)).toBe(STATUS_CLASS.SERVER_ERROR);
    expect(endingIn(COMPLETION.COMPLETE)).toBe(STATUS_CLASS.SUCCESS);
  });
});

describe("outcomeLabelOf", () => {
  it("mostra o código de um desfecho que ele não conhece", () => {
    expect(outcomeLabelOf({ backend: "localhost:3000", outcome: PROXY_ERROR.DESTINATION_UNAVAILABLE, connection: CONNECTION_USE.NEW }, LOCALE.PT_BR)).toBe(PROXY_ERROR.DESTINATION_UNAVAILABLE);
  });
});
