import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { BackendAddress, BackendList } from "../../src/proxy/backend-address.js";
import { BackendHealth } from "../../src/proxy/backend-health.js";
import { SYSTEM_WALL_CLOCK } from "../../src/shared/clock.js";
import { refusedBecause } from "../support/backend-outage.js";
import { availableIn, wholePoolOf } from "../support/backend-pool.js";
import { TEST_LOCALE } from "../support/language.js";
import { LogBook } from "../support/log-book.js";
import { silenceServerLogs } from "../support/tcp-server.js";

const FIRST: BackendAddress = { host: "localhost", port: 3000 };
const SECOND: BackendAddress = { host: "localhost", port: 3001 };
const THIRD: BackendAddress = { host: "localhost", port: 3002 };
const REFUSED = refusedBecause("O backend em localhost:3001 recusou a conexão");

const STARTED_AT = new Date("2026-12-09T14:00:00.000Z");
const FELL_AT = new Date("2026-12-09T14:02:58.100Z");

// Devolve os horários na ordem dada, um por chamada: a partida, e depois cada transição.
function clockReading(...dates: Date[]): () => Date {
  return () => dates.shift() ?? STARTED_AT;
}

let logger: LogBook;

// As transições vão para o log: silenciadas nos testes sem o LogBook, e verificadas pelos que tratam delas.
beforeAll(() => {
  silenceServerLogs();
});

beforeEach(() => {
  logger = new LogBook();
});

function healthLoggingTransitions(backends: BackendList): BackendHealth {
  return new BackendHealth(backends, { wallClock: SYSTEM_WALL_CLOCK, logger });
}

describe("BackendHealth", () => {
  it("começa com todos os backends de pé, na ordem recebida", () => {
    expect(availableIn(new BackendHealth([FIRST, SECOND, THIRD]))).toEqual([FIRST, SECOND, THIRD]);
  });

  it("tira do rodízio o backend marcado como fora, mantendo a ordem dos outros", () => {
    const health = new BackendHealth([FIRST, SECOND, THIRD]);
    health.markDown(SECOND, REFUSED);

    expect(availableIn(health)).toEqual([FIRST, THIRD]);
  });

  it("devolve ao rodízio o backend marcado como de pé", () => {
    const health = new BackendHealth([FIRST, SECOND]);
    health.markDown(SECOND, REFUSED);
    health.markUp(SECOND);

    expect(availableIn(health)).toEqual([FIRST, SECOND]);
  });

  it("explica, numa linha para cada um, por que os backends estão fora", () => {
    const health = new BackendHealth([FIRST, SECOND]);
    health.markDown(FIRST, refusedBecause("O backend em localhost:3000 recusou a conexão"));
    health.markDown(SECOND, refusedBecause("O backend em localhost:3001 não foi encontrado"));

    expect(wholePoolOf(health).describeOutage()[TEST_LOCALE]).toBe(
      "Nenhum backend está disponível para atender a requisição:\n" +
        "- O backend em localhost:3000 recusou a conexão\n" +
        "- O backend em localhost:3001 não foi encontrado",
    );
  });

  it("explica num grupo só a falha dos backends dele", () => {
    const health = new BackendHealth([FIRST, SECOND]);
    health.markDown(FIRST, refusedBecause("O backend em localhost:3000 recusou a conexão"));
    health.markDown(SECOND, REFUSED);

    expect(health.poolOf([SECOND]).describeOutage()[TEST_LOCALE]).not.toContain("localhost:3000");
  });

  it("reconhece o backend pelo endereço, e não pelo objeto", () => {
    const health = new BackendHealth([FIRST]);
    health.markDown({ ...FIRST }, REFUSED);

    expect(health.poolOf([{ ...FIRST }]).listAvailable()).toEqual([]);
  });

  it("avisa no log só quando o backend sai do rodízio, e não a cada falha seguinte", () => {
    const health = healthLoggingTransitions([FIRST, SECOND]);
    health.markDown(SECOND, REFUSED);
    health.markDown(SECOND, REFUSED);

    expect(logger.lines).toEqual([
      { level: "warn", message: `Fora do rodízio. ${REFUSED.message[TEST_LOCALE]}`, fields: { backend: "localhost:3001", error: REFUSED.error } },
    ]);
  });

  it("informa no log só quando o backend volta, e não para um que já estava de pé", () => {
    const health = healthLoggingTransitions([FIRST, SECOND]);
    health.markUp(FIRST);
    health.markDown(SECOND, REFUSED);
    health.markUp(SECOND);

    expect(logger.at("info")).toEqual([{ level: "info", message: "O backend em localhost:3001 voltou ao rodízio", fields: { backend: "localhost:3001" } }]);
  });

  describe("describe", () => {
    it("conta um backend de pé desde a partida", () => {
      const health = new BackendHealth([FIRST], { wallClock: clockReading(STARTED_AT), logger });

      expect(health.describe(FIRST)).toEqual({ since: STARTED_AT });
    });

    it("conta um backend fora desde a queda, com o motivo", () => {
      const health = new BackendHealth([SECOND], { wallClock: clockReading(STARTED_AT, FELL_AT), logger });
      health.markDown(SECOND, REFUSED);

      expect(health.describe(SECOND)).toEqual({ since: FELL_AT, outage: REFUSED });
    });

    it("mantém o horário da queda nas falhas seguintes", () => {
      const health = new BackendHealth([SECOND], { wallClock: clockReading(STARTED_AT, FELL_AT, new Date()), logger });
      health.markDown(SECOND, REFUSED);
      health.markDown(SECOND, REFUSED);

      expect(health.describe(SECOND).since).toEqual(FELL_AT);
    });
  });

  describe("watchTransitions", () => {
    it("avisa quando o backend cai e quando volta, já com o estado novo", () => {
      const health = new BackendHealth([FIRST, SECOND]);
      const seen: string[] = [];
      health.watchTransitions((backend) => seen.push(`${backend.port}:${availableIn(health).includes(backend) ? "up" : "down"}`));

      health.markDown(SECOND, REFUSED);
      health.markUp(SECOND);

      expect(seen).toEqual(["3001:down", "3001:up"]);
    });

    it("não avisa quando nada muda", () => {
      const health = new BackendHealth([FIRST, SECOND]);
      health.markDown(SECOND, REFUSED);
      const listener = vi.fn();
      health.watchTransitions(listener);

      health.markDown(SECOND, REFUSED);
      health.markUp(FIRST);

      expect(listener).not.toHaveBeenCalled();
    });
  });
});
