import { describe, expect, it } from "vitest";

import { CORS_PROBLEM } from "../../../../src/entities/traffic";
import { explainCorsBlock } from "../../../../src/pages/exchange/config/cors-explanations";
import { LOCALE } from "../../../../src/shared/i18n";

describe("explainCorsBlock", () => {
  it("dá o cabeçalho pronto para copiar, com a origem da página", () => {
    const { whatToDo } = explainCorsBlock({ problem: CORS_PROBLEM.MISSING_ALLOW_ORIGIN, origin: "http://localhost:5173" }, LOCALE.PT_BR);

    expect(whatToDo).toContain("Access-Control-Allow-Origin: http://localhost:5173");
  });

  it.each(Object.values(CORS_PROBLEM))("explica o problema %s e o que fazer", (problem) => {
    const { whatHappened, whatToDo } = explainCorsBlock({ problem, origin: "http://localhost:5173", detail: "X" }, LOCALE.PT_BR);

    expect(whatHappened).not.toBe("");
    expect(whatToDo).not.toBe("");
  });
});
