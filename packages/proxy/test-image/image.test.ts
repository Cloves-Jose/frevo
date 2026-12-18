import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { BACKEND_BODY, BACKEND_PORT, Containers, DASHBOARD_PORT, FREVO_PORT, logsOf, readText, runImage, stopContainer } from "./containers.ts";

const PACKAGE = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")) as { version: string };
const BACKEND = `api:${BACKEND_PORT}`;
const SEVERAL_PROBES_MS = 10_000;
const READABLE_BY_ALL = 0o755;

let containers: Containers;

beforeAll(() => {
  containers = new Containers();
  containers.startBackend("api");
});

afterAll(() => {
  containers.remove();
});

describe("a imagem do frevo", () => {
  it("roda o comando frevo, com as opções depois do nome da imagem", () => {
    expect(runImage(["--version"])).toBe(PACKAGE.version);
  });

  it("não roda como root", () => {
    expect(runImage(["-un"], ["--entrypoint", "id"])).toBe("node");
  });

  it("encaminha a um backend da mesma rede", async () => {
    expect(await readText(containers.startFrevo(["--target", BACKEND]), FREVO_PORT)).toBe(BACKEND_BODY);
  });

  it("serve o painel na porta publicada", async () => {
    expect(await readText(containers.startFrevo(["--target", BACKEND]), DASHBOARD_PORT)).toContain('<div id="root">');
  });

  it("lê o frevo.config.ts montado em /config", async () => {
    const directory = mkdtempSync(path.join(tmpdir(), "frevo-config-"));
    chmodSync(directory, READABLE_BY_ALL);
    writeFileSync(path.join(directory, "frevo.config.ts"), `export default { targets: ["${BACKEND}"] as string[] };`);
    const frevo = containers.startFrevo([], ["--volume", `${directory}:/config:ro`]);

    expect(await readText(frevo, FREVO_PORT)).toBe(BACKEND_BODY);
    rmSync(directory, { recursive: true });
  });

  it("fala inglês, sem um idioma configurado no contêiner", () => {
    expect(runImage(["--help"])).toContain("Usage: frevo");
  });

  it("segue o idioma do LANG do contêiner", () => {
    expect(runImage(["--help"], ["--env", "LANG=es_ES.UTF-8"])).toContain("--target <dirección>");
  });

  // O DNS do Docker leva segundos para dizer que um contêiner parado não existe.
  it("mantém no rodízio um backend de pé, com outros parados", async () => {
    const stopped = ["parado-1:80", "parado-2:80"].flatMap((target) => ["--target", target]);
    const frevo = containers.startFrevo(["--target", BACKEND, ...stopped]);

    await delay(SEVERAL_PROBES_MS);

    expect(logsOf(frevo)).not.toContain(`Out of rotation. The backend at ${BACKEND}`);
  });

  it("encerra em ordem com o docker stop, sem interromper nada", async () => {
    const frevo = containers.startFrevo(["--target", BACKEND]);
    await readText(frevo, FREVO_PORT);

    await stopContainer(frevo);

    expect(logsOf(frevo)).toContain("Shut down, without interrupting any request");
  });
});
