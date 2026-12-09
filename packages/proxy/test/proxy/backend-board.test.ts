import { BACKEND_STATE, PROXY_ERROR, type BackendStatus } from "@frevo/events";
import { beforeEach, describe, expect, it } from "vitest";
import type { BackendAddress } from "../../src/proxy/backend-address.js";
import { BackendBoard } from "../../src/proxy/backend-board.js";
import { BackendHealth } from "../../src/proxy/backend-health.js";
import { createLoadBalancer } from "../../src/proxy/load-balancer.js";
import { refusedBecause } from "../support/backend-outage.js";
import { silenceServerLogs } from "../support/tcp-server.js";
import { LogBook } from "../support/log-book.js";

const FIRST: BackendAddress = { host: "localhost", port: 3001 };
const SECOND: BackendAddress = { host: "localhost", port: 3002 };
const STARTED_AT = new Date("2026-12-09T14:00:00.000Z");
const FELL_AT = new Date("2026-12-09T14:02:58.100Z");

interface Board {
  board: BackendBoard;
  health: BackendHealth;
}

// A saúde lê o relógio na partida e, depois, a cada transição.
function boardFor(...transitionTimes: Date[]): Board {
  const health = new BackendHealth([FIRST, SECOND], { wallClock: () => transitionTimes.shift() ?? STARTED_AT, logger: new LogBook() });
  return { board: new BackendBoard(health, createLoadBalancer("round-robin", health)), health };
}

describe("BackendBoard", () => {
  beforeEach(() => silenceServerLogs());

  it("lista os backends na ordem da linha de comando, de pé desde a partida", () => {
    expect(boardFor(STARTED_AT).board.listStatuses()).toEqual([
      { address: "localhost:3001", state: BACKEND_STATE.UP, since: STARTED_AT.toISOString(), inFlight: 0 },
      { address: "localhost:3002", state: BACKEND_STATE.UP, since: STARTED_AT.toISOString(), inFlight: 0 },
    ]);
  });

  it("mostra o backend fora com o código do motivo e o horário da queda", () => {
    const { board, health } = boardFor(STARTED_AT, FELL_AT);
    health.markDown(SECOND, refusedBecause("O backend recusou a conexão"));

    expect(board.listStatuses()[1]).toEqual({
      address: "localhost:3002",
      state: BACKEND_STATE.DOWN,
      since: FELL_AT.toISOString(),
      reason: PROXY_ERROR.CONNECTION_REFUSED,
      inFlight: 0,
    });
  });

  it("conta as requisições em andamento pelo balanceador", () => {
    const health = new BackendHealth([FIRST]);
    const balancer = createLoadBalancer("round-robin", health);
    balancer.acquire();
    balancer.acquire();

    expect(new BackendBoard(health, balancer).listStatuses()[0]?.inFlight).toBe(2);
  });

  it("avisa cada queda e cada volta com o estado novo do backend", () => {
    const { board, health } = boardFor(STARTED_AT);
    const seen: BackendStatus[] = [];
    board.watch((status) => seen.push(status));

    health.markDown(FIRST, refusedBecause("O backend recusou a conexão"));
    health.markUp(FIRST);

    expect(seen.map(({ address, state }) => `${address}:${state}`)).toEqual(["localhost:3001:down", "localhost:3001:up"]);
  });
});
