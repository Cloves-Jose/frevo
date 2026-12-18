import { beforeAll, describe, expect, it } from "vitest";
import type { BackendAddress, BackendList } from "../../src/proxy/backend-address.js";
import { BackendHealth } from "../../src/proxy/backend-health.js";
import { InFlightRequests, type BackendLease } from "../../src/proxy/in-flight-requests.js";
import {
  createLoadBalancer,
  parseBalancingStrategy,
  type BalancingStrategy,
  type LoadBalancer,
} from "../../src/proxy/load-balancer.js";
import { silenceServerLogs } from "../support/tcp-server.js";
import { refusedBecause } from "../support/backend-outage.js";
import { wholePoolOf } from "../support/backend-pool.js";
import { saying } from "../support/language.js";

const FIRST: BackendAddress = { host: "localhost", port: 3000 };
const SECOND: BackendAddress = { host: "localhost", port: 3001 };
const THIRD: BackendAddress = { host: "localhost", port: 3002 };

interface BalancedBackends {
  balancer: LoadBalancer;
  health: BackendHealth;
  inFlight: InFlightRequests;
}

describe("round-robin", () => {
  it("empresta os backends em rodízio, voltando ao primeiro depois do último", () => {
    const { balancer } = balance("round-robin", [FIRST, SECOND, THIRD]);

    expect(acquireTimes(balancer, 4)).toEqual([FIRST, SECOND, THIRD, FIRST]);
  });

  it("com um backend só, empresta sempre ele", () => {
    expect(acquireTimes(balance("round-robin", [FIRST]).balancer, 2)).toEqual([FIRST, FIRST]);
  });

  it("não muda o rodízio quando um backend é devolvido", () => {
    const { balancer } = balance("round-robin", [FIRST, SECOND]);
    acquire(balancer).release();

    expect(acquire(balancer).backend).toBe(SECOND);
  });
});

describe("least-connections", () => {
  it("empresta o backend com menos requisições em andamento", () => {
    const { balancer } = balance("least-connections", [FIRST, SECOND]);
    const [, second] = holdBackends(balancer, 2);
    second?.release();

    expect(acquire(balancer).backend).toBe(SECOND);
  });

  it("no empate, segue o rodízio", () => {
    const { balancer } = balance("least-connections", [FIRST, SECOND, THIRD]);

    expect(Array.from({ length: 4 }, () => acquireAndRelease(balancer))).toEqual([FIRST, SECOND, THIRD, FIRST]);
  });

  it("evita o backend ocupado até que ele seja devolvido", () => {
    const { balancer } = balance("least-connections", [FIRST, SECOND]);
    const [busy] = holdBackends(balancer, 1);

    expect(Array.from({ length: 2 }, () => acquireAndRelease(balancer))).toEqual([SECOND, SECOND]);
    busy?.release();
    expect(Array.from({ length: 2 }, () => acquireAndRelease(balancer))).toEqual([SECOND, FIRST]);
  });

  it("conta só uma vez o mesmo backend devolvido duas vezes", () => {
    const { balancer } = balance("least-connections", [FIRST, SECOND]);
    const [first] = holdBackends(balancer, 2);
    first?.release();
    first?.release();

    expect(acquireTimes(balancer, 2)).toEqual([FIRST, SECOND]);
  });
});

describe.each<BalancingStrategy>(["round-robin", "least-connections"])("%s contando as requisições em andamento", (strategy) => {
  it("conta o backend emprestado até ele ser devolvido", () => {
    const { balancer, inFlight } = balance(strategy, [FIRST, SECOND]);
    const [first] = holdBackends(balancer, 1);
    const counted = inFlight.countOf(FIRST);
    first?.release();

    expect([counted, inFlight.countOf(FIRST)]).toEqual([1, 0]);
  });

  it("conta zero para um backend que nunca foi emprestado", () => {
    expect(balance(strategy, [FIRST, SECOND]).inFlight.countOf(SECOND)).toBe(0);
  });

  it("conta só uma vez o mesmo empréstimo devolvido duas vezes", () => {
    const { balancer, inFlight } = balance(strategy, [FIRST]);
    const [first] = holdBackends(balancer, 2);
    first?.release();
    first?.release();

    expect(inFlight.countOf(FIRST)).toBe(1);
  });
});

describe.each<BalancingStrategy>(["round-robin", "least-connections"])("%s com um backend fora do rodízio", (strategy) => {
  beforeAll(() => {
    silenceServerLogs();
  });

  it("reveza só entre os backends de pé, sem dar duas vezes seguidas ao vizinho do que caiu", () => {
    const { balancer, health } = balance(strategy, [FIRST, SECOND, THIRD]);
    health.markDown(SECOND, refusedBecause("recusou a conexão"));

    expect(Array.from({ length: 4 }, () => acquireAndRelease(balancer))).toEqual([FIRST, THIRD, FIRST, THIRD]);
  });

  it("volta a emprestar o backend que voltou ao rodízio", () => {
    const { balancer, health } = balance(strategy, [FIRST, SECOND]);
    health.markDown(FIRST, refusedBecause("recusou a conexão"));
    health.markUp(FIRST);

    expect(Array.from({ length: 2 }, () => acquireAndRelease(balancer))).toEqual([FIRST, SECOND]);
  });

  it("sem nenhum backend de pé, falha explicando por que cada um está fora", () => {
    const { balancer, health } = balance(strategy, [FIRST, SECOND]);
    health.markDown(FIRST, refusedBecause("O backend em localhost:3000 recusou a conexão"));
    health.markDown(SECOND, refusedBecause("O backend em localhost:3001 recusou a conexão"));

    expect(balancer.acquire()).toEqual({ ok: false, error: wholePoolOf(health).describeOutage() });
  });
});

describe("um backend em duas rotas", () => {
  it("no least-connections, pesa também as requisições da outra rota", () => {
    const health = new BackendHealth([FIRST, SECOND]);
    const inFlight = new InFlightRequests();
    const otherRoute = createLoadBalancer("round-robin", health.poolOf([{ ...FIRST }]), inFlight);
    const balancer = createLoadBalancer("least-connections", wholePoolOf(health), inFlight);

    acquire(otherRoute);

    expect(acquire(balancer).backend).toEqual(SECOND);
  });
});

describe("parseBalancingStrategy", () => {
  it.each(["round-robin", "least-connections"])("aceita %s", (name) => {
    expect(parseBalancingStrategy(name)).toEqual({ ok: true, value: name });
  });

  it("recusa uma estratégia desconhecida, listando as conhecidas", () => {
    expect(parseBalancingStrategy("random")).toEqual({
      ok: false,
      error: saying('Estratégia de balanceamento desconhecida: "random". Use round-robin ou least-connections'),
    });
  });

  it("não confunde uma propriedade de todo objeto com uma estratégia", () => {
    expect(parseBalancingStrategy("toString").ok).toBe(false);
  });
});

function balance(strategy: BalancingStrategy, backends: BackendList): BalancedBackends {
  const health = new BackendHealth(backends);
  const inFlight = new InFlightRequests();
  return { balancer: createLoadBalancer(strategy, wholePoolOf(health), inFlight), health, inFlight };
}

// Nos testes com backends de pé, o empréstimo nunca falha: uma falha aqui é erro do próprio teste.
function acquire(balancer: LoadBalancer): BackendLease {
  const lease = balancer.acquire();
  if (!lease.ok) {
    throw new Error(`Esperava um backend emprestado: ${lease.error}`);
  }
  return lease.value;
}

function acquireTimes(balancer: LoadBalancer, times: number): BackendAddress[] {
  return holdBackends(balancer, times).map((lease) => lease.backend);
}

// Empréstimos que o teste ainda não devolveu: requisições em andamento.
function holdBackends(balancer: LoadBalancer, times: number): BackendLease[] {
  return Array.from({ length: times }, () => acquire(balancer));
}

// Uma requisição que já terminou: o backend volta logo ao balanceador.
function acquireAndRelease(balancer: LoadBalancer): BackendAddress {
  const lease = acquire(balancer);
  lease.release();
  return lease.backend;
}
