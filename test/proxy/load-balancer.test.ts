import { describe, expect, it } from "vitest";
import type { BackendAddress } from "../../src/proxy/backend-address.js";
import { createLoadBalancer, parseBalancingStrategy, type BackendLease, type LoadBalancer } from "../../src/proxy/load-balancer.js";

const FIRST: BackendAddress = { host: "localhost", port: 3000 };
const SECOND: BackendAddress = { host: "localhost", port: 3001 };
const THIRD: BackendAddress = { host: "localhost", port: 3002 };

describe("round-robin", () => {
  it("empresta os backends em rodízio, voltando ao primeiro depois do último", () => {
    const balancer = createLoadBalancer("round-robin", [FIRST, SECOND, THIRD]);

    expect(acquireTimes(balancer, 4)).toEqual([FIRST, SECOND, THIRD, FIRST]);
  });

  it("com um backend só, empresta sempre ele", () => {
    expect(acquireTimes(createLoadBalancer("round-robin", [FIRST]), 2)).toEqual([FIRST, FIRST]);
  });

  it("não muda o rodízio quando um backend é devolvido", () => {
    const balancer = createLoadBalancer("round-robin", [FIRST, SECOND]);
    balancer.acquire().release();

    expect(balancer.acquire().backend).toBe(SECOND);
  });
});

describe("least-connections", () => {
  it("empresta o backend com menos requisições em andamento", () => {
    const balancer = createLoadBalancer("least-connections", [FIRST, SECOND]);
    const [, second] = holdBackends(balancer, 2);
    second?.release();

    expect(balancer.acquire().backend).toBe(SECOND);
  });

  it("no empate, segue o rodízio", () => {
    const balancer = createLoadBalancer("least-connections", [FIRST, SECOND, THIRD]);

    expect(Array.from({ length: 4 }, () => acquireAndRelease(balancer))).toEqual([FIRST, SECOND, THIRD, FIRST]);
  });

  it("evita o backend ocupado até que ele seja devolvido", () => {
    const balancer = createLoadBalancer("least-connections", [FIRST, SECOND]);
    const [busy] = holdBackends(balancer, 1);

    expect(Array.from({ length: 2 }, () => acquireAndRelease(balancer))).toEqual([SECOND, SECOND]);
    busy?.release();
    expect(Array.from({ length: 2 }, () => acquireAndRelease(balancer))).toEqual([SECOND, FIRST]);
  });

  it("conta só uma vez o mesmo backend devolvido duas vezes", () => {
    const balancer = createLoadBalancer("least-connections", [FIRST, SECOND]);
    const [first] = holdBackends(balancer, 2);
    first?.release();
    first?.release();

    expect(acquireTimes(balancer, 2)).toEqual([FIRST, SECOND]);
  });
});

describe("parseBalancingStrategy", () => {
  it.each(["round-robin", "least-connections"])("aceita %s", (name) => {
    expect(parseBalancingStrategy(name)).toEqual({ ok: true, value: name });
  });

  it("recusa uma estratégia desconhecida, listando as conhecidas", () => {
    expect(parseBalancingStrategy("random")).toEqual({
      ok: false,
      error: 'Estratégia de balanceamento desconhecida: "random". Use round-robin ou least-connections',
    });
  });

  it("não confunde uma propriedade de todo objeto com uma estratégia", () => {
    expect(parseBalancingStrategy("toString").ok).toBe(false);
  });
});

function acquireTimes(balancer: LoadBalancer, times: number): BackendAddress[] {
  return holdBackends(balancer, times).map((lease) => lease.backend);
}

// Empréstimos que o teste ainda não devolveu: requisições em andamento.
function holdBackends(balancer: LoadBalancer, times: number): BackendLease[] {
  return Array.from({ length: times }, () => balancer.acquire());
}

// Uma requisição que já terminou: o backend volta logo ao balanceador.
function acquireAndRelease(balancer: LoadBalancer): BackendAddress {
  const lease = balancer.acquire();
  lease.release();
  return lease.backend;
}
