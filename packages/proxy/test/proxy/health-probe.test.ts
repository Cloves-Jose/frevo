import { setTimeout as delay } from "node:timers/promises";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { BackendAddress } from "../../src/proxy/backend-address.js";
import { BackendHealth } from "../../src/proxy/backend-health.js";
import { HealthProbes, type ProbeSettings } from "../../src/proxy/health-probe.js";
import { findUnusedPort, neverReply, startFakeBackend, type FakeBackend } from "../support/fake-backend.js";
import { TEST_LOCALE } from "../support/language.js";
import { LOCALHOST, silenceServerLogs } from "../support/tcp-server.js";
import { refusedBecause } from "../support/backend-outage.js";
import { availableIn, wholePoolOf } from "../support/backend-pool.js";

// Curtos para que o teste não espere os 2 s de produção.
const FAST_PROBES: ProbeSettings = { intervalMs: 30, timeoutMs: 15 };
// Sem uma segunda rodada durante o teste: só a primeira, feita na partida, pode ter mudado o estado.
const FIRST_ROUND_ONLY: ProbeSettings = { intervalMs: 60_000, timeoutMs: 1_000 };
// Várias rodadas da sonda rápida: se ela ainda estivesse rodando, já teria mudado o estado.
const SEVERAL_ROUNDS_MS = 100;

let probes: HealthProbes | undefined;
let backend: FakeBackend | undefined;

beforeAll(() => {
  silenceServerLogs();
});

afterEach(async () => {
  probes?.stop();
  await backend?.close();
  probes = undefined;
  backend = undefined;
});

describe("HealthProbes", () => {
  it("tira do rodízio, já na primeira rodada, um backend que não está ouvindo", async () => {
    const health = new BackendHealth([localBackendAt(await findUnusedPort())]);
    probes = new HealthProbes(health, FIRST_ROUND_ONLY);

    probes.start();

    await vi.waitFor(() => expect(availableIn(health)).toEqual([]));
  });

  it("explica o motivo com as dicas dos erros de conexão", async () => {
    const health = new BackendHealth([localBackendAt(await findUnusedPort())]);
    probes = new HealthProbes(health, FAST_PROBES);

    probes.start();

    await vi.waitFor(() => expect(wholePoolOf(health).describeOutage()[TEST_LOCALE]).toContain("recusou a conexão. Confira se ele está rodando"));
  });

  it("traz de volta ao rodízio o backend que voltou a ouvir", async () => {
    backend = await startFakeBackend(neverReply);
    const address = localBackendAt(backend.port);
    const health = new BackendHealth([address]);
    health.markDown(address, refusedBecause("O backend reiniciou"));
    probes = new HealthProbes(health, FAST_PROBES);

    probes.start();

    await vi.waitFor(() => expect(availableIn(health)).toEqual([address]));
  });

  it("para de sondar depois do stop", async () => {
    backend = await startFakeBackend(neverReply);
    const address = localBackendAt(backend.port);
    const health = new BackendHealth([address]);
    probes = new HealthProbes(health, FAST_PROBES);
    probes.start();
    probes.stop();
    await delay(SEVERAL_ROUNDS_MS);

    health.markDown(address, refusedBecause("Marcado pelo teste"));
    await delay(SEVERAL_ROUNDS_MS);

    expect(availableIn(health)).toEqual([]);
  });

  it("não envia nada ao backend sondado", async () => {
    backend = await startFakeBackend(neverReply);
    probes = new HealthProbes(new BackendHealth([localBackendAt(backend.port)]), FAST_PROBES);

    probes.start();
    await delay(SEVERAL_ROUNDS_MS);

    expect(backend.received).toEqual([]);
  });
});

function localBackendAt(port: number): BackendAddress {
  return { host: LOCALHOST, port };
}
