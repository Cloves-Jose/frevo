import { labelText, type LocalizedText } from "../shared/localized-text.js";
import { combineNamedResults, combineResults, fail, succeed, type Result } from "../shared/result.js";
import { isFields, readFields, readFlagText, readText, readTextList, type Fields } from "./content-shapes.js";
import { CONFIG_MESSAGES } from "./messages.js";
import { OPTION_NAMES, parseOptions, REUSE_CONNECTIONS, ROUTES, TARGETS, type OptionTexts, type ParsedOptions } from "./options.js";
import { readRoutes } from "./route-options.js";

type Profiles = ReadonlyMap<string, ParsedOptions>;

const PROFILES = "profiles";
const NO_PROFILES: Fields = {};
// Quase toda opção é um texto, como na linha de comando.
const OPTION_READERS = {
    ...Object.fromEntries(OPTION_NAMES.map((name) => [name, readText])),
    [TARGETS]: readTextList,
    [ROUTES]: readRoutes,
    [REUSE_CONNECTIONS]: readFlagText,
};

// O conteúdo do arquivo: as opções gerais e os perfis, por nome.
export interface ConfigContent {
    general: ParsedOptions;
    profiles: Profiles;
}

// Os tipos não garantem o conteúdo: quem o escreveu pode ter ignorado o editor. Todos os perfis são conferidos, e não
// só o escolhido, para um erro não esperar o dia em que o perfil for usado.
export function readConfig(content: unknown): Result<ConfigContent, LocalizedText> {
    if (!isFields(content)) {
        return fail(CONFIG_MESSAGES.exportIsNotObject);
    }

    const { [PROFILES]: profiles = NO_PROFILES, ...general } = content;
    return combineNamedResults({ general: readOptions(general), profiles: readProfiles(profiles) });
}

// As opções que valem, da mais fraca para a mais forte: as gerais e, com --profile, as do perfil.
export function selectOptions({ general, profiles }: ConfigContent, profile: string | undefined): Result<ParsedOptions[], LocalizedText> {
    if (profile === undefined) {
        return succeed([general]);
    }

    const chosen = profiles.get(profile);
    return chosen === undefined ? fail(describeUnknownProfile(profile, [...profiles.keys()])) : succeed([general, chosen]);
}

function describeUnknownProfile(profile: string, names: readonly string[]): LocalizedText {
    return names.length === 0 ? CONFIG_MESSAGES.noProfiles(profile) : CONFIG_MESSAGES.unknownProfile(profile, names.join(", "));
}

function readProfiles(profiles: unknown): Result<Profiles, LocalizedText> {
    if (!isFields(profiles)) {
        return fail(labelText(PROFILES, CONFIG_MESSAGES.profilesAreNotObject));
    }

    const entries = combineResults(Object.entries(profiles).map(([name, options]) => readProfile(name, options)));
    return entries.ok ? succeed(new Map(entries.value)) : entries;
}

function readProfile(name: string, content: unknown): Result<[string, ParsedOptions], LocalizedText> {
    const options = isFields(content) ? readOptions(content) : fail(CONFIG_MESSAGES.profileIsNotObject);
    return options.ok ? succeed([name, options.value]) : fail(CONFIG_MESSAGES.inProfile(name, options.error));
}

function readOptions(fields: Fields): Result<ParsedOptions, LocalizedText> {
    const texts = readFields(fields, OPTION_READERS);
    return texts.ok ? parseOptions(texts.value as OptionTexts, (name) => name) : texts;
}
