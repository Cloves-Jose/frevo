import { COMPLETION, EXCHANGE_PHASE, TUNNEL_CLOSER } from "@frevo/events";
import { describe, expect, it } from "vitest";

import { formatExchangeBytes, formatExchangeDuration } from "../../../../src/entities/traffic";
import { LOCALE } from "../../../../src/shared/i18n";
import { buildExchange } from "../../../support/traffic-snapshot";

const FINISHED = {
  ...buildExchange("1", EXCHANGE_PHASE.FINISHED),
  timings: { firstByteMs: 20, totalMs: 1234 },
  outcome: { completion: COMPLETION.COMPLETE, bodyBytes: 512 },
};

describe("formatExchangeDuration", () => {
  it("mostra a duração da troca terminada", () => {
    expect(formatExchangeDuration(FINISHED, LOCALE.PT_BR)).toBe("1,2 s");
  });

  it("mostra a troca sem fim ainda como em andamento", () => {
    expect(formatExchangeDuration(buildExchange("1"), LOCALE.PT_BR)).toBe("em andamento");
  });
});

describe("formatExchangeBytes", () => {
  it("mostra os bytes do corpo da resposta", () => {
    expect(formatExchangeBytes(FINISHED, LOCALE.PT_BR)).toBe("512 B");
  });

  it("soma os dois sentidos de um túnel", () => {
    const tunnel = { bytesToBackend: 1024, bytesToClient: 1024, closedBy: TUNNEL_CLOSER.CLIENT };

    expect(formatExchangeBytes({ ...FINISHED, outcome: { ...FINISHED.outcome, tunnel } }, LOCALE.PT_BR)).toBe("2 KiB");
  });

  it("mostra um traço antes do fim da troca", () => {
    expect(formatExchangeBytes(buildExchange("1"), LOCALE.PT_BR)).toBe("—");
  });
});
