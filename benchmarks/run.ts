import { writeFileSync } from "node:fs";
import { cpus } from "node:os";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { docker } from "./docker.ts";
import { measure, SCENARIOS, WARM_UP } from "./load.ts";
import { formatTable, type Round, type TargetRounds } from "./report.ts";
import { FREVO_IMAGE, readPeakMemoryBytes, removeEverything, REQUIRED_CPUS, startBackend, stopProxy, TARGETS, type Target } from "./targets.ts";

const ROUNDS = 3;
const REPOSITORY_DIRECTORY = path.resolve(import.meta.dirname, "..");
const RESULTS_FILE = path.join(import.meta.dirname, "results.json");
const READY_DELAY_MS = 2_000;

async function main(): Promise<void> {
    assertEnoughCpus();
    docker(["build", "--quiet", "--tag", FREVO_IMAGE, REPOSITORY_DIRECTORY]);
    removeEverything();
    try {
        startBackend();
        publish(await runRounds());
    } finally {
        removeEverything();
    }
}

function assertEnoughCpus(): void {
    const available = Number(docker(["info", "--format", "{{.NCPU}}"]));
    if (available < REQUIRED_CPUS) {
        throw new Error(`O Docker tem ${available} CPUs, e as medições separam o proxy, o backend e a carga em ${REQUIRED_CPUS}`);
    }
}

// Todos os alvos a cada rodada, e não três vezes seguidas o mesmo: o que a máquina fizer no meio atinge a todos.
async function runRounds(): Promise<TargetRounds[]> {
    const results = TARGETS.map((target) => ({ target, name: target.name, rounds: [] as Round[] }));
    for (let round = 1; round <= ROUNDS; round += 1) {
        for (const { target, rounds } of results) {
            console.log(`Rodada ${round} de ${ROUNDS}: ${target.name}`);
            rounds.push(await runTarget(target));
        }
    }
    return results.map(({ name, rounds }) => ({ name, rounds }));
}

async function runTarget(target: Target): Promise<Round> {
    target.start();
    await delay(READY_DELAY_MS);
    measure(target.url, WARM_UP);
    const throughput = measure(target.url, SCENARIOS.throughput);
    const latency = measure(target.url, SCENARIOS.latency);
    const transfer = measure(target.url, SCENARIOS.transfer);
    const peakMemoryBytes = readPeakMemoryBytes(target);
    stopProxy();
    return { throughput, latency, transfer, peakMemoryBytes };
}

function publish(targets: readonly TargetRounds[]): void {
    const machine = { cpu: cpus()[0]?.model, docker: docker(["info", "--format", "{{.ServerVersion}}, {{.KernelVersion}}"]) };
    writeFileSync(RESULTS_FILE, `${JSON.stringify({ measuredAt: new Date().toISOString(), machine, targets }, undefined, 2)}\n`);
    console.log(`\n${formatTable(targets)}\n\nCada rodada em ${RESULTS_FILE}`);
}

await main();
