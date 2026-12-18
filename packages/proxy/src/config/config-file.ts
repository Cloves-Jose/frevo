import { existsSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { labelText, type LocalizedText } from "../shared/localized-text.js";
import { fail, succeed, type Result } from "../shared/result.js";
import { readConfig, selectOptions } from "./config-reader.js";
import { CONFIG_MESSAGES } from "./messages.js";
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

// Só na pasta atual, ou no caminho pedido: o arquivo é código e roda na partida, então não é procurado em outro lugar.
export async function loadConfigSource(choice: ConfigChoice, directory: string): Promise<Result<ConfigSource, LocalizedText>> {
    const filePath = findConfigFile(choice, directory);
    if (filePath === undefined) {
        return withoutFile(choice);
    }

    const content = await importConfig(filePath);
    const config = content.ok ? readConfig(content.value) : content;
    const options = config.ok ? selectOptions(config.value, choice.profile) : config;
    return options.ok ? succeed({ filePath, options: options.value }) : fail(labelText(path.basename(filePath), options.error));
}

function findConfigFile({ configPath }: ConfigChoice, directory: string): string | undefined {
    const names = configPath === undefined ? DEFAULT_FILE_NAMES : [configPath];
    return names.map((name) => path.resolve(directory, name)).find((filePath) => existsSync(filePath));
}

function withoutFile({ configPath, profile }: ConfigChoice): Result<ConfigSource, LocalizedText> {
    if (configPath !== undefined) {
        return fail(CONFIG_MESSAGES.fileNotFound(configPath));
    }
    if (profile !== undefined) {
        return fail(CONFIG_MESSAGES.profileWithoutFile(profile));
    }
    return succeed({ options: [] });
}

// O próprio Node apaga os tipos e roda o arquivo: nenhum compilador entra no frevo.
async function importConfig(filePath: string): Promise<Result<unknown, LocalizedText>> {
    try {
        return readDefaultExport(await import(pathToFileURL(filePath).href));
    } catch (error) {
        return fail(describeImportFailure(filePath, error));
    }
}

function readDefaultExport(module: { default?: unknown }): Result<unknown, LocalizedText> {
    return module.default === undefined ? fail(CONFIG_MESSAGES.missingDefaultExport) : succeed(module.default);
}

function describeImportFailure(filePath: string, error: unknown): LocalizedText {
    const message = error instanceof Error ? error.message : String(error);
    return CONFIG_MESSAGES.unreadableFile(message, chooseHint(filePath, error));
}

function chooseHint(filePath: string, error: unknown): LocalizedText {
    if ((error as NodeJS.ErrnoException | undefined)?.code === UNKNOWN_EXTENSION_CODE) {
        return CONFIG_MESSAGES.oldNodeHint;
    }
    const isAmbiguous = error instanceof SyntaxError && path.extname(filePath) === AMBIGUOUS_EXTENSION;
    return isAmbiguous ? CONFIG_MESSAGES.commonJsHint : CONFIG_MESSAGES.noHint;
}
