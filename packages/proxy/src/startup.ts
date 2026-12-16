import path from "node:path";
import { parseCommandLine } from "./cli.js";
import { loadConfigSource, type ConfigSource } from "./config/config-file.js";
import { resolveSettings, type FrevoSettings } from "./config/resolve-settings.js";
import { optionalField } from "./shared/optional-field.js";
import { succeed, type Result } from "./shared/result.js";

export interface Startup {
    settings: FrevoSettings;
    // "frevo.config.ts, perfil instavel"; ausente sem arquivo.
    configDescription?: string;
}

// Junta as fontes na ordem da força: o arquivo, o perfil e, acima deles, a linha de comando.
export async function readStartup(args: string[], directory: string): Promise<Result<Startup, string>> {
    const commandLine = parseCommandLine(args);
    if (!commandLine.ok) {
        return commandLine;
    }

    const { options, config } = commandLine.value;
    const source = await loadConfigSource(config, directory);
    if (!source.ok) {
        return source;
    }
    const settings = resolveSettings([...source.value.options, options]);
    const description = describeSource(source.value, config.profile);
    return settings.ok ? succeed({ settings: settings.value, ...optionalField("configDescription", description) }) : settings;
}

function describeSource({ filePath }: ConfigSource, profile: string | undefined): string | undefined {
    if (filePath === undefined) {
        return undefined;
    }
    const name = path.basename(filePath);
    return profile === undefined ? name : `${name}, perfil ${profile}`;
}
