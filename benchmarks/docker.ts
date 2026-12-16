import { execFileSync } from "node:child_process";

const MAX_OUTPUT_BYTES = 64 * 1024 * 1024;
const FAILURE_TOLERATED = { stdio: "ignore" } as const;

export function docker(args: readonly string[]): string {
    return execFileSync("docker", args, { encoding: "utf8", maxBuffer: MAX_OUTPUT_BYTES, stdio: ["ignore", "pipe", "inherit"] }).trim();
}

// Para apagar o que talvez nem exista: sobras de uma execução interrompida.
export function dockerIfPossible(args: readonly string[]): void {
    try {
        execFileSync("docker", args, FAILURE_TOLERATED);
    } catch {
        return;
    }
}
