import type { ChildProcess } from "node:child_process";
import { once } from "node:events";
import http from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { InstalledPackage, IS_WINDOWS } from "./installed-package.ts";

const PACKAGE_VERSION = /^\d+\.\d+\.\d+/;
const BACKEND_BODY = "resposta do backend";
const READY = /Dashboard at http/;

let installed: InstalledPackage;

beforeAll(() => {
  installed = new InstalledPackage();
});

afterAll(() => {
  installed.remove();
});

describe("o que o pacote leva", () => {
  it("só o código compilado, o painel, os arquivos de exemplo e os documentos", () => {
    const entries = new Set(installed.listInstalledFiles().map((name) => name.split("/")[0]));
    expect([...entries].sort()).toEqual(["LICENSE", "README.md", "dashboard-ui", "dist", "package.json", "public"]);
  });

  it("instala sem nenhuma dependência", () => {
    expect(installed.listInstalledPackages()).toEqual(["frevo-proxy"]);
  });

  it("não depende do nome do formato dos eventos, que não está no npm", () => {
    const compiled = installed.listInstalledFiles().filter((name) => /^dist\/.+\.(js|d\.ts)$/.test(name));
    expect(compiled.filter((name) => installed.readInstalledFile(name).includes('"@frevo/events"'))).toEqual([]);
  });
});

describe("o comando frevo", () => {
  it("mostra a versão", () => {
    expect(installed.run(["--version"])).toMatch(PACKAGE_VERSION);
  });

  it("mostra a ajuda no idioma pedido", () => {
    expect(installed.run(["--help", "--lang", "es"])).toContain("--target <dirección>");
  });
});

describe("o frevo instalado", () => {
  let backend: http.Server;
  let frevo: ChildProcess;
  let frevoPort: number;
  let dashboardPort: number;

  beforeAll(async () => {
    backend = http.createServer((_, response) => response.end(BACKEND_BODY));
    const backendPort = await listen(backend);
    [frevoPort, dashboardPort] = await findFreePorts();
    const args = ["--target", `localhost:${backendPort}`, "--port", String(frevoPort), "--dashboard-port", String(dashboardPort), "--lang", "en"];
    frevo = installed.start(args);
    await waitUntilReady(frevo);
  });

  afterAll(() => {
    backend.close();
  });

  it("encaminha ao backend", async () => {
    expect(await readText(frevoPort, "/")).toBe(BACKEND_BODY);
  });

  it("serve o painel", async () => {
    expect(await readText(dashboardPort, "/")).toContain('<div id="root">');
  });

  // No Windows, um processo não consegue enviar a outro um SIGTERM que ele possa tratar.
  it.skipIf(IS_WINDOWS)("encerra em ordem com o SIGTERM", async () => {
    frevo.kill("SIGTERM");

    expect(await once(frevo, "exit")).toEqual([0, null]);
  });
});

describe("o tipo do frevo.config.ts", () => {
  it("aceita uma configuração válida", () => {
    expect(installed.typecheck(configWith('targets: ["localhost:3000"]'))).toBe("");
  });

  it("aponta uma opção que não existe", () => {
    expect(installed.typecheck(configWith('target: "localhost:3000"'))).toContain("'target' does not exist");
  });
});

function configWith(option: string): string {
  return `import type { FrevoConfig } from "frevo-proxy";\nexport default { ${option} } satisfies FrevoConfig;\n`;
}

// Continua lendo a saída depois de pronto: um pipe fechado derrubaria o frevo na próxima linha de log.
function waitUntilReady(frevo: ChildProcess): Promise<void> {
  let output = "";
  return new Promise((resolve, reject) => {
    const collect = (chunk: unknown): void => {
      output += String(chunk);
      if (READY.test(output)) resolve();
    };
    frevo.stdout?.on("data", collect);
    frevo.stderr?.on("data", collect);
    frevo.once("exit", () => reject(new Error(`O frevo encerrou antes de ficar pronto: ${output}`)));
  });
}

// As duas abertas ao mesmo tempo, para o sistema não dar a mesma duas vezes.
async function findFreePorts(): Promise<[number, number]> {
  const servers: [http.Server, http.Server] = [http.createServer(), http.createServer()];
  const ports: [number, number] = [await listen(servers[0]), await listen(servers[1])];
  await Promise.all(servers.map((server) => once(server.close(), "close")));
  return ports;
}

async function listen(server: http.Server): Promise<number> {
  await once(server.listen(0), "listening");
  return (server.address() as AddressInfo).port;
}

async function readText(port: number, path: string): Promise<string> {
  const response = await fetch(`http://localhost:${port}${path}`);
  return response.text();
}
