import type { Locale } from "@frevo/events";
import path from "node:path";
import { parseCommandLine } from "./cli.js";
import { loadConfigSource, type ConfigSource } from "./config/config-file.js";
import type { ParsedOptions } from "./config/options.js";
import { resolveSettings, type FrevoSettings } from "./config/resolve-settings.js";
import { FREVO_MESSAGES } from "./messages.js";
import type { LocalizedText } from "./shared/localized-text.js";
import { optionalField } from "./shared/optional-field.js";
import { fail, succeed, type Failure, type Result } from "./shared/result.js";

// De onde o frevo foi chamado: a pasta em que procurar o arquivo, e o idioma em que responder até as opções dizerem outro.
export interface StartupEnvironment {
    directory: string;
    locale: Locale;
}

export interface Startup {
    settings: FrevoSettings;
    // De onde as configurações vieram; ausente sem arquivo.
    configNotice?: LocalizedText;
}

// O que está errado, no idioma mais próximo do que a pessoa escolheu: o do arquivo só é conhecido depois de lido.
export interface StartupError {
    message: LocalizedText;
    locale: Locale;
}

// Junta as fontes na ordem da força: o idioma do sistema, o arquivo, o perfil e, acima deles, a linha de comando.
export async function readStartup(args: string[], { directory, locale }: StartupEnvironment): Promise<Result<Startup, StartupError>> {
    const commandLine = parseCommandLine(args);
    if (!commandLine.ok) {
        return failIn(locale, commandLine.error);
    }

    const { options, config } = commandLine.value;
    const source = await loadConfigSource(config, directory);
    if (!source.ok) {
        return failIn(locale, source.error);
    }
    const sources = [{ lang: locale }, ...source.value.options, options];
    const settings = resolveSettings(sources);
    const notice = describeSource(source.value, config.profile);
    return settings.ok ? succeed({ settings: settings.value, ...optionalField("configNotice", notice) }) : failIn(findLanguage(sources) ?? locale, settings.error);
}

function failIn(locale: Locale, message: LocalizedText): Failure<StartupError> {
    return fail({ message, locale });
}

// O da fonte mais forte que escolheu um.
function findLanguage(sources: readonly ParsedOptions[]): Locale | undefined {
    return sources.findLast(({ lang }) => lang !== undefined)?.lang;
}

function describeSource({ filePath }: ConfigSource, profile: string | undefined): LocalizedText | undefined {
    if (filePath === undefined) {
        return undefined;
    }
    const name = path.basename(filePath);
    return profile === undefined ? FREVO_MESSAGES.configRead(name) : FREVO_MESSAGES.configReadWithProfile(name, profile);
}
