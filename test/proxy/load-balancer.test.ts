import { describe, expect, it } from "vitest";
import type { BackendAddress } from "../../src/proxy/backend-address.js";
import { createRoundRobin, type LoadBalancer } from "../../src/proxy/load-balancer.js";

const FIRST: BackendAddress = { host: "localhost", port: 3000 };
const SECOND: BackendAddress = { host: "localhost", port: 3001 };
const THIRD: BackendAddress = { host: "localhost", port: 3002 };

describe("createRoundRobin", () => {
  it("empresta os backends em rodízio, voltando ao primeiro depois do último", () => {
    const balancer = createRoundRobin([FIRST, SECOND, THIRD]);

    expect(acquireTimes(balancer, 4)).toEqual([FIRST, SECOND, THIRD, FIRST]);
  });

  it("com um backend só, empresta sempre ele", () => {
    expect(acquireTimes(createRoundRobin([FIRST]), 2)).toEqual([FIRST, FIRST]);
  });

  it("não muda o rodízio quando um backend é devolvido", () => {
    const balancer = createRoundRobin([FIRST, SECOND]);
    balancer.acquire().release();

    expect(balancer.acquire().backend).toBe(SECOND);
  });
});

function acquireTimes(balancer: LoadBalancer, times: number): BackendAddress[] {
  return Array.from({ length: times }, () => balancer.acquire().backend);
}
