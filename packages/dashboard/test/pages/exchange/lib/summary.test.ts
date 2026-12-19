import { CONNECTION_USE, COMPLETION, RESPONSE_ORIGIN, TUNNEL_CLOSER, ATTEMPT_RESPONDED, type ExchangeEvent } from "@frevo/events";
import { describe, expect, it } from "vitest";

import { backendOf, summarizeExchange } from "../../../../src/pages/exchange/lib/summary";
import { LOCALE } from "../../../../src/shared/i18n";
import { buildExchange } from "../../../support/traffic-snapshot";

const ATTEMPTS = [{ backend: "localhost:3000", outcome: ATTEMPT_RESPONDED, connection: CONNECTION_USE.NEW }] as const;
const COMPLETE = { completion: COMPLETION.COMPLETE, bodyBytes: 512 } as const;

function summaryOf(overrides: Partial<ExchangeEvent>): Record<string, string> {
  return Object.fromEntries(summarizeExchange({ ...buildExchange("1"), ...overrides }, LOCALE.PT_BR).map(({ label, value }) => [label, value]));
}

describe("summarizeExchange", () => {
  it("mostra os bytes que vieram do backend e os que foram ao cliente", () => {
    expect(summaryOf({ attempts: ATTEMPTS, outcome: COMPLETE })).toMatchObject({ "Do backend": "512 B", "Ao cliente": "512 B", Resposta: "inteira" });
  });

  it("não atribui ao backend os bytes de um erro que o frevo gerou", () => {
    const response = { ...buildExchange("1").response, origin: RESPONSE_ORIGIN.PROXY };

    expect(summaryOf({ attempts: ATTEMPTS, outcome: COMPLETE, response })["Do backend"]).toBe("0 B");
  });

  it("não fala do backend quando nenhum foi procurado", () => {
    expect(summaryOf({ outcome: COMPLETE })).not.toHaveProperty("Do backend");
  });

  it("mostra quanto da espera foi simulada pelo chaos", () => {
    expect(summaryOf({ chaos: { latencyMs: 187 } })["Latência simulada"]).toBe("187 ms");
  });

  it("mostra a falha simulada, e não inventa os bytes do corpo que ela descartou", () => {
    expect(summaryOf({ attempts: ATTEMPTS, outcome: COMPLETE, chaos: { fault: "drop" } })).toMatchObject({
      "Falha simulada": "conexão derrubada",
      "Do backend": "—",
    });
  });

  it("não fala de chaos quando ele está desligado", () => {
    expect(summaryOf({})).not.toHaveProperty("Latência simulada");
  });

  it("mostra os dois sentidos de um túnel e quem o fechou", () => {
    const tunnel = { bytesToBackend: 10, bytesToClient: 20, closedBy: TUNNEL_CLOSER.CLIENT };

    expect(summaryOf({ attempts: ATTEMPTS, outcome: { ...COMPLETE, tunnel } })).toMatchObject({
      "Cliente → backend": "10 B",
      "Backend → cliente": "20 B",
      "Fechado por": "cliente",
    });
  });

  it.each([
    { client: { address: "127.0.0.1", port: 5000 }, shown: "127.0.0.1:5000" },
    { client: { address: "::1", port: 5000 }, shown: "[::1]:5000" },
    { client: { address: "::1" }, shown: "::1" },
    { client: { address: "::ffff:127.0.0.1", port: 5000 }, shown: "127.0.0.1:5000" },
  ])("escreve o cliente como $shown", ({ client, shown }) => {
    expect(summaryOf({ client })["Cliente"]).toBe(shown);
  });

  it("numa recusa, mostra quanto tinha chegado no lugar do corpo", () => {
    const { request: _, ...refused } = buildExchange("1");
    const labels = summarizeExchange({ ...refused, received: { firstLine: "GET", bytes: 3 } }, LOCALE.PT_BR);

    expect(labels).toContainEqual({ label: "Bytes recebidos", value: "3 B" });
  });
});

describe("backendOf", () => {
  it("dá o último procurado quando nenhum respondeu", () => {
    expect(backendOf({ ...buildExchange("1"), attempts: ATTEMPTS })).toBe("localhost:3000");
  });
});
