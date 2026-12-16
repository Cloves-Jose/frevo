import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { readStartup } from "../../src/startup.js";

let directory: string;

beforeEach(async () => {
  directory = await mkdtemp(path.join(tmpdir(), "frevo-config-"));
  await writeFile(path.join(directory, "package.json"), '{ "type": "module" }');
});

afterEach(async () => {
  await rm(directory, { recursive: true, force: true });
});

async function writeConfig(content: string, name = "frevo.config.ts"): Promise<void> {
  await writeFile(path.join(directory, name), content);
}

const WITH_PROFILE = `
  interface Anything { targets: string[] }
  export default {
    targets: ["localhost:3000"], timeout: "10s", port: 9000,
    profiles: { lento: { timeout: "2m" }, instavel: { chaos: "unstable-backend" } },
  } satisfies Anything & Record<string, unknown>;`;

describe("readStartup", () => {
  it("sem arquivo, usa só a linha de comando", async () => {
    expect(await readStartup(["--port", "9100"], directory)).toEqual({ ok: true, value: { settings: expect.objectContaining({ ports: { frevo: 9100, dashboard: 8081 } }) } });
  });

  it("lê o frevo.config.ts da pasta, e diz de onde leu", async () => {
    await writeConfig(WITH_PROFILE);

    expect(await readStartup([], directory)).toMatchObject({
      value: { configDescription: "frevo.config.ts", settings: { ports: { frevo: 9000 }, proxy: { timeouts: { responseMs: 10_000 } } } },
    });
  });

  it("lê também o frevo.config.mts", async () => {
    await writeConfig("export default { port: 9300 };", "frevo.config.mts");

    expect(await readStartup([], directory)).toMatchObject({ value: { settings: { ports: { frevo: 9300 } } } });
  });

  it("lê o arquivo do --config no lugar do da pasta", async () => {
    await writeConfig(WITH_PROFILE);
    await writeConfig("export default { port: 9200 };", "outro.ts");

    expect(await readStartup(["--config", "outro.ts"], directory)).toMatchObject({ value: { configDescription: "outro.ts", settings: { ports: { frevo: 9200 } } } });
  });

  it("o perfil vale sobre as opções gerais, e a linha de comando sobre o perfil", async () => {
    await writeConfig(WITH_PROFILE);

    const withProfile = await readStartup(["--profile", "lento"], directory);
    const overridden = await readStartup(["--profile", "lento", "--timeout", "1s"], directory);

    expect(withProfile).toMatchObject({ value: { configDescription: "frevo.config.ts, perfil lento", settings: { proxy: { timeouts: { responseMs: 120_000 } } } } });
    expect(overridden).toMatchObject({ value: { settings: { ports: { frevo: 9000 }, proxy: { timeouts: { responseMs: 1_000 } } } } });
  });

  it.each([
    { scenario: "um --config que não existe", args: ["--config", "nada.ts"], message: 'não encontrado: "nada.ts"' },
    { scenario: "um --profile sem arquivo", args: ["--profile", "lento"], message: 'O perfil "lento" precisa de um frevo.config.ts' },
  ])("recusa $scenario", async ({ args, message }) => {
    expect(await readStartup(args, directory)).toEqual({ ok: false, error: expect.stringContaining(message) });
  });

  it.each([
    { scenario: "um arquivo sem export default", content: "export const port = 9000;", message: "precisa de um export default" },
    { scenario: "um erro lançado pelo arquivo", content: 'throw new Error("faltou a variável");', message: "faltou a variável" },
    { scenario: "um perfil desconhecido", content: WITH_PROFILE, message: 'Perfil desconhecido: "outro". Os declarados são: lento, instavel' },
  ])("recusa $scenario, com o nome do arquivo", async ({ content, message }) => {
    await writeConfig(content);

    const startup = await readStartup(["--profile", "outro"], directory);

    expect(startup).toEqual({ ok: false, error: expect.stringMatching(/^frevo\.config\.ts: /) });
    expect(startup).toEqual({ ok: false, error: expect.stringContaining(message) });
  });
});
