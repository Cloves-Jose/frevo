import { execFileSync, execSync, spawn, type ChildProcess } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { PACKAGE_DIRECTORY } from "../scripts/package-paths.ts";

const PACKAGE_NAME = "frevo-proxy";
const TYPESCRIPT_COMPILER = path.resolve(PACKAGE_DIRECTORY, "../../node_modules/typescript/bin/tsc");
const INSTALL_FLAGS = ["--no-audit", "--no-fund", "--no-package-lock"];
// Um pacote já publicado, como frevo-proxy@1.1.1, no lugar do que acabou de ser compilado.
const PUBLISHED_PACKAGE = process.env.FREVO_PACKAGE;
export const IS_WINDOWS = process.platform === "win32";

// O pacote como alguém o recebe: do npm, ou empacotado agora, e instalado numa pasta vazia, fora do repositório.
export class InstalledPackage {
  readonly directory = mkdtempSync(path.join(tmpdir(), "frevo-package-"));
  readonly #processes: ChildProcess[] = [];

  constructor() {
    const source = PUBLISHED_PACKAGE ?? this.#pack();
    writeFileSync(path.join(this.directory, "package.json"), JSON.stringify({ name: "app", private: true, type: "module" }));
    this.#npm(["install", ...INSTALL_FLAGS, source], this.directory);
  }

  // Pelo comando que o npm criou a partir do "bin", como o npx faz.
  run(args: readonly string[]): string {
    const command = path.join(this.directory, "node_modules", ".bin", IS_WINDOWS ? "frevo.cmd" : "frevo");
    return runCommand(IS_WINDOWS ? quote(command) : command, args, this.directory);
  }

  // Direto no Node: no Windows, encerrar o .cmd deixaria o processo do frevo vivo.
  start(args: readonly string[]): ChildProcess {
    const child = spawn(process.execPath, [path.join(this.#installedDirectory, "dist", "index.js"), ...args], { cwd: this.directory });
    this.#processes.push(child);
    return child;
  }

  listInstalledPackages(): string[] {
    return readdirSync(path.join(this.directory, "node_modules")).filter((name) => !name.startsWith("."));
  }

  listInstalledFiles(): string[] {
    const names = readdirSync(this.#installedDirectory, { recursive: true, encoding: "utf8" });
    return names.map((name) => name.replaceAll(path.sep, "/"));
  }

  readInstalledFile(name: string): string {
    return readFileSync(path.join(this.#installedDirectory, name), "utf8");
  }

  // Verifica um frevo.config.ts num projeto sem os tipos do Node, e sem pular os .d.ts do pacote.
  typecheck(config: string): string {
    const file = path.join(this.directory, "frevo.config.ts");
    writeFileSync(file, config);
    const flags = ["--noEmit", "--strict", "--module", "nodenext", "--types", "", "--ignoreConfig", file];
    try {
      return execFileSync(process.execPath, [TYPESCRIPT_COMPILER, ...flags], { cwd: this.directory, encoding: "utf8" });
    } catch (error) {
      return String((error as { stdout?: unknown }).stdout);
    } finally {
      rmSync(file);
    }
  }

  remove(): void {
    this.#processes.forEach((child) => child.kill("SIGKILL"));
    rmSync(this.directory, { recursive: true, force: true, maxRetries: 10 });
  }

  get #installedDirectory(): string {
    return path.join(this.directory, "node_modules", PACKAGE_NAME);
  }

  #pack(): string {
    const [packed] = JSON.parse(this.#npm(["pack", "--json", "--pack-destination", this.directory], PACKAGE_DIRECTORY)) as [PackResult];
    return path.join(this.directory, packed.filename);
  }

  #npm(args: readonly string[], cwd: string): string {
    return runCommand("npm", args, cwd);
  }
}

interface PackResult {
  filename: string;
}

// No Windows, o npm e os comandos que ele instala são arquivos .cmd, que o Node só roda por um shell.
function runCommand(command: string, args: readonly string[], cwd: string): string {
  const options = { cwd, encoding: "utf8" } as const;
  return IS_WINDOWS ? execSync([command, ...args.map(quote)].join(" "), options) : execFileSync(command, args, options);
}

function quote(text: string): string {
  return `"${text}"`;
}
