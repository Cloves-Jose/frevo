import { execFile, execFileSync, spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { promisify } from "node:util";

const IMAGE = process.env.FREVO_IMAGE ?? "frevo:test";
// Mais que os 5 s que o frevo dá às requisições em andamento.
const STOP_TIMEOUT_SECONDS = "10";
const RETRY_INTERVAL_MS = 200;
const MAX_ATTEMPTS = 50;
export const FREVO_PORT = 8080;
export const DASHBOARD_PORT = 8081;
export const BACKEND_BODY = "resposta do backend";
export const BACKEND_PORT = 3000;
const BACKEND_SCRIPT = `require("node:http").createServer((_, response) => response.end("${BACKEND_BODY}")).listen(${BACKEND_PORT})`;

// Os contêineres de um teste, numa rede própria, todos removidos no fim.
export class Containers {
  readonly #network = `frevo-test-${randomUUID()}`;
  readonly #names: string[] = [];

  constructor() {
    docker(["network", "create", this.#network]);
  }

  // Um backend com o Node da própria imagem, para o teste não baixar outra.
  startBackend(alias: string): void {
    this.#start(["--network-alias", alias, "--entrypoint", "node", IMAGE, "--eval", BACKEND_SCRIPT]);
  }

  // As portas do contêiner vão para portas livres, só desta máquina.
  startFrevo(args: readonly string[], options: readonly string[] = []): string {
    const ports = [FREVO_PORT, DASHBOARD_PORT].flatMap((port) => ["--publish", `127.0.0.1::${port}`]);
    return this.#start([...ports, ...options, IMAGE, ...args]);
  }

  remove(): void {
    if (this.#names.length > 0) {
      docker(["rm", "--force", ...this.#names]);
    }
    docker(["network", "rm", this.#network]);
  }

  #start(args: readonly string[]): string {
    const name = `frevo-test-${randomUUID()}`;
    this.#names.push(name);
    docker(["run", "--detach", "--name", name, "--network", this.#network, ...args]);
    return name;
  }
}

export function docker(args: readonly string[]): string {
  return execFileSync("docker", args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
}

// Sem bloquear o processo do teste: o cliente dele precisa responder ao fechamento da conexão, como um navegador.
export async function stopContainer(container: string): Promise<void> {
  await promisify(execFile)("docker", ["stop", "--timeout", STOP_TIMEOUT_SECONDS, container]);
}

// Os avisos saem no stderr do contêiner, e o docker logs os mantém lá.
export function logsOf(container: string): string {
  const { stdout, stderr } = spawnSync("docker", ["logs", container], { encoding: "utf8" });
  return stdout + stderr;
}

export function runImage(args: readonly string[], options: readonly string[] = []): string {
  return docker(["run", "--rm", ...options, IMAGE, ...args]);
}

// Como o navegador chega ao contêiner: pela porta publicada, com localhost no Host.
export async function readText(container: string, port: number): Promise<string> {
  const [, publishedPort] = docker(["port", container, `${port}/tcp`]).split(":");
  const response = await fetchWhenReady(`http://localhost:${publishedPort}/`);
  return response.text();
}

async function fetchWhenReady(url: string, attempt = 1): Promise<Response> {
  const response = await fetch(url).catch(() => undefined);
  if (response?.ok || attempt === MAX_ATTEMPTS) {
    return response ?? fetch(url);
  }
  await delay(RETRY_INTERVAL_MS);
  return fetchWhenReady(url, attempt + 1);
}
