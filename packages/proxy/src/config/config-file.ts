import { existsSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { fail, succeed, type Result } from "../shared/result.js";
import { readConfig, selectOptions } from "./config-reader.js";
import type { ParsedOptions } from "./options.js";

// O que a linha de comando diz sobre o arquivo: onde ele está (--config) e qual perfil usar (--profile).
export interface ConfigChoice {
    configPath?: string;
    profile?: string;
}

export interface ConfigSource {
    // Ausente sem arquivo, o caso comum: o frevo não precisa dele.
    filePath?: string;
    // Da mais fraca para a mais forte.
    options: readonly ParsedOptions[];
}

// O .mts é sempre lido como ES module, mesmo num projeto com "type": "commonjs".
const DEFAULT_FILE_NAMES: readonly string[] = ["frevo.config.ts", "frevo.config.mts"];
const AMBIGUOUS_EXTENSION = ".ts";
const UNKNOWN_EXTENSION_CODE = "ERR_UNKNOWN_FILE_EXTENSION";
const COMMONJS_HINT = '. Se o package.json do projeto tem "type": "commonjs", renomeie o arquivo para frevo.config.mts';
const OLD_NODE_HINT = ". Para ler um arquivo TypeScript, o frevo precisa do Node 22.18 ou mais novo";
const NO_HINT = "";

// Só na pasta atual, ou no caminho pedido: o arquivo é código e roda na partida, então não é procurado em outro lugar.
export async function loadConfigSource(choice: ConfigChoice, directory: string): Promise<Result<ConfigSource, string>> {
    const filePath = findConfigFile(choice, directory);
    if (filePath === undefined) {
        return withoutFile(choice);
    }

    const content = await importConfig(filePath);
    const config = content.ok ? readConfig(content.value) : content;
    const options = config.ok ? selectOptions(config.value, choice.profile) : config;
    return options.ok ? succeed({ filePath, options: options.value }) : fail(`${path.basename(filePath)}: ${options.error}`);
}

function findConfigFile({ configPath }: ConfigChoice, directory: string): string | undefined {
    const names = configPath === undefined ? DEFAULT_FILE_NAMES : [configPath];
    return names.map((name) => path.resolve(directory, name)).find((filePath) => existsSync(filePath));
}

function withoutFile({ configPath, profile }: ConfigChoice): Result<ConfigSource, string> {
    if (configPath !== undefined) {
        return fail(`Arquivo de configuração não encontrado: "${configPath}"`);
    }
    if (profile !== undefined) {
        return fail(`O perfil "${profile}" precisa de um frevo.config.ts na pasta atual, ou do --config com o caminho dele`);
    }
    return succeed({ options: [] });
}

// O próprio Node apaga os tipos e roda o arquivo: nenhum compilador entra no frevo.
async function importConfig(filePath: string): Promise<Result<unknown, string>> {
    try {
        return readDefaultExport(await import(pathToFileURL(filePath).href));
    } catch (error) {
        return fail(describeImportFailure(filePath, error));
    }
}

function readDefaultExport(module: { default?: unknown }): Result<unknown, string> {
    return module.default === undefined ? fail("precisa de um export default com as opções") : succeed(module.default);
}

function describeImportFailure(filePath: string, error: unknown): string {
    const message = error instanceof Error ? error.message : String(error);
    return `não foi possível ler o arquivo (${message})${chooseHint(filePath, error)}`;
}

function chooseHint(filePath: string, error: unknown): string {
    if ((error as NodeJS.ErrnoException | undefined)?.code === UNKNOWN_EXTENSION_CODE) {
        return OLD_NODE_HINT;
    }
    return error instanceof SyntaxError && path.extname(filePath) === AMBIGUOUS_EXTENSION ? COMMONJS_HINT : NO_HINT;
}
