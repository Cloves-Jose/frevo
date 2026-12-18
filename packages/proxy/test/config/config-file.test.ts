import { LOCALE } from "@frevo/events";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { readStartup, type StartupEnvironment } from "../../src/startup.js";
import { TEST_LOCALE, saying } from "../support/language.js";

let directory: string;

beforeEach(async () => {
  directory = await mkdtemp(path.join(tmpdir(), "frevo-config-"));
  await writeFile(path.join(directory, "package.json"), '{ "type": "module" }');
});

afterEach(async () => {
  await rm(directory, { recursive: true, force: true });
});

function environment(): StartupEnvironment {
  return { directory, locale: TEST_LOCALE };
}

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
    expect(await readStartup(["--port", "9100"], environment())).toEqual({ ok: true, value: { settings: expect.objectContaining({ ports: { frevo: 9100, dashboard: 8081 } }) } });
  });

  it("lê o frevo.config.ts da pasta, e diz de onde leu", async () => {
    await writeConfig(WITH_PROFILE);

    expect(await readStartup([], environment())).toMatchObject({
      value: { configNotice: saying("frevo.config.ts"), settings: { ports: { frevo: 9000 }, proxy: { timeouts: { responseMs: 10_000 } } } },
    });
  });

  it("lê também o frevo.config.mts", async () => {
    await writeConfig("export default { port: 9300 };", "frevo.config.mts");

    expect(await readStartup([], environment())).toMatchObject({ value: { settings: { ports: { frevo: 9300 } } } });
  });

  it("lê o arquivo do --config no lugar do da pasta", async () => {
    await writeConfig(WITH_PROFILE);
    await writeConfig("export default { port: 9200 };", "outro.ts");

    expect(await readStartup(["--config", "outro.ts"], environment())).toMatchObject({ value: { configNotice: saying("outro.ts"), settings: { ports: { frevo: 9200 } } } });
  });

  it("o perfil vale sobre as opções gerais, e a linha de comando sobre o perfil", async () => {
    await writeConfig(WITH_PROFILE);

    const withProfile = await readStartup(["--profile", "lento"], environment());
    const overridden = await readStartup(["--profile", "lento", "--timeout", "1s"], environment());

    expect(withProfile).toMatchObject({ value: { configNotice: saying("frevo.config.ts, perfil lento"), settings: { proxy: { timeouts: { responseMs: 120_000 } } } } });
    expect(overridden).toMatchObject({ value: { settings: { ports: { frevo: 9000 }, proxy: { timeouts: { responseMs: 1_000 } } } } });
  });

  it.each([
    { scenario: "um --config que não existe", args: ["--config", "nada.ts"], message: 'não encontrado: "nada.ts"' },
    { scenario: "um --profile sem arquivo", args: ["--profile", "lento"], message: 'O perfil "lento" precisa de um frevo.config.ts' },
  ])("recusa $scenario", async ({ args, message }) => {
    expect(await readStartup(args, environment())).toEqual({ ok: false, error: { message: saying(message), locale: TEST_LOCALE } });
  });

  it.each([
    { scenario: "um arquivo sem export default", content: "export const port = 9000;", message: "precisa de um export default" },
    { scenario: "um erro lançado pelo arquivo", content: 'throw new Error("faltou a variável");', message: "faltou a variável" },
    { scenario: "um perfil desconhecido", content: WITH_PROFILE, message: 'Perfil desconhecido: "outro". Os declarados são: lento, instavel' },
  ])("recusa $scenario, com o nome do arquivo", async ({ content, message }) => {
    await writeConfig(content);

    const startup = await readStartup(["--profile", "outro"], environment());

    expect(startup).toEqual({ ok: false, error: { message: saying("frevo.config.ts: "), locale: TEST_LOCALE } });
    expect(startup).toEqual({ ok: false, error: { message: saying(message), locale: TEST_LOCALE } });
  });
});

describe("o idioma da partida", () => {
  const IN_SPANISH = 'export default { lang: "es", profiles: { ingles: { lang: "en" } } };';

  it("é o do sistema quando ninguém escolhe outro", async () => {
    expect(await readStartup([], { directory, locale: LOCALE.ES })).toMatchObject({ value: { settings: { locale: LOCALE.ES, log: { locale: LOCALE.ES } } } });
  });

  it.each([
    { source: "o arquivo vale sobre o sistema", args: [], locale: LOCALE.ES },
    { source: "o perfil, sobre o arquivo", args: ["--profile", "ingles"], locale: LOCALE.EN },
    { source: "a linha de comando, sobre o perfil", args: ["--profile", "ingles", "--lang", "pt"], locale: LOCALE.PT_BR },
  ])("$source", async ({ args, locale }) => {
    await writeConfig(IN_SPANISH);

    expect(await readStartup(args, environment())).toMatchObject({ value: { settings: { locale } } });
  });

  it("um erro nas opções juntas sai no idioma que o arquivo escolheu", async () => {
    await writeConfig('export default { lang: "es", port: 9000, dashboardPort: 9000 };');

    expect(await readStartup([], environment())).toMatchObject({ ok: false, error: { locale: LOCALE.ES } });
  });
});
