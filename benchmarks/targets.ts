import path from "node:path";
import { docker, dockerIfPossible } from "./docker.ts";

export const FREVO_IMAGE = "frevo:benchmark";
export const NGINX_IMAGE = "public.ecr.aws/nginx/nginx:1.30-alpine";
export const NETWORK = "frevo-benchmark";
const BACKEND = "frevo-benchmark-backend";
const PROXY = "frevo-benchmark-proxy";

// Cada papel nas próprias CPUs, para um não tomar o tempo do outro. As CPUs lógicas 2 e 3 costumam ser o mesmo núcleo
// físico: a 3 fica parada, e o proxy tem um núcleo inteiro.
const PROXY_CPU = "2";
const BACKEND_CPUS = "4,5";
export const LOAD_CPUS = "6,7";
export const REQUIRED_CPUS = 8;

// Um arquivo pequeno, como a resposta de uma API, e um grande, como um download.
export const SMALL_FILE = "small.json";
export const LARGE_FILE = "large.bin";
const CREATE_FILES = `head -c 1024 /dev/zero | tr '\\0' 'x' > /srv/${SMALL_FILE} && head -c 10485760 /dev/zero > /srv/${LARGE_FILE}`;

// Quem recebe a carga: o backend, sem ninguém na frente, ou um proxy. O start sobe o proxy, quando há um.
export interface Target {
    name: string;
    url: string;
    start(): void;
}

const NGINX_CONFIG = "/etc/nginx/nginx.conf";
const MINIMAL_PROXY = "/node-proxy.cjs";
const FREVO_CONFIG = "/config/frevo.config.ts";
const PROXY_URL = `http://${PROXY}:8080`;

export const TARGETS: readonly Target[] = [
    { name: "Sem proxy", url: `http://${BACKEND}`, start: () => undefined },
    { name: "frevo", url: PROXY_URL, start: () => startProxy([FREVO_IMAGE, "--target", "backend:80"]) },
    { name: "Proxy mínimo com node:http", url: PROXY_URL, start: startMinimalProxy },
    { name: "Nginx", url: PROXY_URL, start: () => startNginx("keepalive.conf") },
    { name: "frevo, uma conexão por requisição", url: PROXY_URL, start: startFrevoWithoutReuse },
    { name: "Nginx, uma conexão por requisição", url: PROXY_URL, start: () => startNginx("close.conf") },
];

export function startBackend(): void {
    docker(["network", "create", NETWORK]);
    const options = ["--name", BACKEND, "--network-alias", "backend", "--cpuset-cpus", BACKEND_CPUS, ...mount("nginx/backend.conf", NGINX_CONFIG)];
    runDetached([...options, NGINX_IMAGE, "sh", "-c", `${CREATE_FILES} && exec nginx -g 'daemon off;'`]);
}

export function stopProxy(): void {
    dockerIfPossible(["rm", "--force", PROXY]);
}

export function removeEverything(): void {
    stopProxy();
    dockerIfPossible(["rm", "--force", BACKEND]);
    dockerIfPossible(["network", "rm", NETWORK]);
}

// O maior uso de memória desde que o contêiner subiu (cgroup v2).
export function readPeakMemoryBytes({ url }: Target): number {
    return url === PROXY_URL ? Number(docker(["exec", PROXY, "cat", "/sys/fs/cgroup/memory.peak"])) : 0;
}

function startNginx(config: string): void {
    startProxy([...mount(`nginx/${config}`, NGINX_CONFIG), NGINX_IMAGE]);
}

function startFrevoWithoutReuse(): void {
    startProxy([...mount("no-reuse.config.ts", FREVO_CONFIG), FREVO_IMAGE, "--target", "backend:80"]);
}

// Com o Node da imagem do frevo: a mesma versão para os dois.
function startMinimalProxy(): void {
    startProxy([...mount("node-proxy.cjs", MINIMAL_PROXY), "--entrypoint", "node", FREVO_IMAGE, MINIMAL_PROXY]);
}

// Sem guardar o log: os dois o escrevem, mas o que se mede é o proxy, e não o disco.
function startProxy(args: readonly string[]): void {
    runDetached(["--name", PROXY, "--cpuset-cpus", PROXY_CPU, "--log-driver", "none", ...args]);
}

function runDetached(args: readonly string[]): void {
    docker(["run", "--detach", "--network", NETWORK, ...args]);
}

function mount(file: string, containerPath: string): string[] {
    return ["--volume", `${path.join(import.meta.dirname, file)}:${containerPath}:ro`];
}
