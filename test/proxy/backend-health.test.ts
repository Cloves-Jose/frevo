import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from "vitest";
import type { BackendAddress } from "../../src/proxy/backend-address.js";
import { BackendHealth } from "../../src/proxy/backend-health.js";

const FIRST: BackendAddress = { host: "localhost", port: 3000 };
const SECOND: BackendAddress = { host: "localhost", port: 3001 };
const THIRD: BackendAddress = { host: "localhost", port: 3002 };
const REFUSED = "O backend em localhost:3001 recusou a conexão";

let warn: MockInstance<typeof console.warn>;
let log: MockInstance<typeof console.log>;

// As transições vão para o log: silenciadas aqui, e verificadas pelos testes que tratam delas.
beforeEach(() => {
  warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
  log = vi.spyOn(console, "log").mockImplementation(() => undefined);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("BackendHealth", () => {
  it("começa com todos os backends de pé, na ordem recebida", () => {
    expect(new BackendHealth([FIRST, SECOND, THIRD]).listAvailable()).toEqual([FIRST, SECOND, THIRD]);
  });

  it("tira do rodízio o backend marcado como fora, mantendo a ordem dos outros", () => {
    const health = new BackendHealth([FIRST, SECOND, THIRD]);
    health.markDown(SECOND, REFUSED);

    expect(health.listAvailable()).toEqual([FIRST, THIRD]);
  });

  it("devolve ao rodízio o backend marcado como de pé", () => {
    const health = new BackendHealth([FIRST, SECOND]);
    health.markDown(SECOND, REFUSED);
    health.markUp(SECOND);

    expect(health.listAvailable()).toEqual([FIRST, SECOND]);
  });

  it("explica, numa linha para cada um, por que os backends estão fora", () => {
    const health = new BackendHealth([FIRST, SECOND]);
    health.markDown(FIRST, "O backend em localhost:3000 recusou a conexão");
    health.markDown(SECOND, "O backend em localhost:3001 não foi encontrado");

    expect(health.describeOutage()).toBe(
      "Nenhum backend está disponível para atender a requisição:\n" +
        "- O backend em localhost:3000 recusou a conexão\n" +
        "- O backend em localhost:3001 não foi encontrado",
    );
  });

  it("avisa no log só quando o backend sai do rodízio, e não a cada falha seguinte", () => {
    const health = new BackendHealth([FIRST, SECOND]);
    health.markDown(SECOND, REFUSED);
    health.markDown(SECOND, REFUSED);

    expect(warn.mock.calls).toEqual([[`Fora do rodízio. ${REFUSED}`]]);
  });

  it("avisa no log só quando o backend volta, e não para um que já estava de pé", () => {
    const health = new BackendHealth([FIRST, SECOND]);
    health.markUp(FIRST);
    health.markDown(SECOND, REFUSED);
    health.markUp(SECOND);

    expect(log.mock.calls).toEqual([["O backend em localhost:3001 voltou ao rodízio"]]);
  });
});
