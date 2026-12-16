import { combineNamedResults, combineResults, fail, succeed, type Result } from "../shared/result.js";
import { isFields, readFields, readText, readTextList, type Fields } from "./content-shapes.js";
import { OPTION_NAMES, parseOptions, ROUTES, TARGETS, type OptionTexts, type ParsedOptions } from "./options.js";
import { readRoutes } from "./route-options.js";

type Profiles = ReadonlyMap<string, ParsedOptions>;

const PROFILES = "profiles";
const NO_PROFILES: Fields = {};
// Quase toda opção é um texto, como na linha de comando.
const OPTION_READERS = { ...Object.fromEntries(OPTION_NAMES.map((name) => [name, readText])), [TARGETS]: readTextList, [ROUTES]: readRoutes };

// O conteúdo do arquivo: as opções gerais e os perfis, por nome.
export interface ConfigContent {
    general: ParsedOptions;
    profiles: Profiles;
}

// Os tipos não garantem o conteúdo: quem o escreveu pode ter ignorado o editor. Todos os perfis são conferidos, e não
// só o escolhido, para um erro não esperar o dia em que o perfil for usado.
export function readConfig(content: unknown): Result<ConfigContent, string> {
    if (!isFields(content)) {
        return fail("O export default precisa ser um objeto com as opções");
    }

    const { [PROFILES]: profiles = NO_PROFILES, ...general } = content;
    return combineNamedResults({ general: readOptions(general), profiles: readProfiles(profiles) });
}

// As opções que valem, da mais fraca para a mais forte: as gerais e, com --profile, as do perfil.
export function selectOptions({ general, profiles }: ConfigContent, profile: string | undefined): Result<ParsedOptions[], string> {
    if (profile === undefined) {
        return succeed([general]);
    }

    const chosen = profiles.get(profile);
    return chosen === undefined ? fail(describeUnknownProfile(profile, [...profiles.keys()])) : succeed([general, chosen]);
}

function describeUnknownProfile(profile: string, names: readonly string[]): string {
    const available = names.length === 0 ? "O arquivo não declara nenhum, em profiles" : `Os declarados são: ${names.join(", ")}`;
    return `Perfil desconhecido: "${profile}". ${available}`;
}

function readProfiles(profiles: unknown): Result<Profiles, string> {
    if (!isFields(profiles)) {
        return fail(`${PROFILES}: precisa ser um objeto, com um perfil em cada nome`);
    }

    const entries = combineResults(Object.entries(profiles).map(([name, options]) => readProfile(name, options)));
    return entries.ok ? succeed(new Map(entries.value)) : entries;
}

function readProfile(name: string, content: unknown): Result<[string, ParsedOptions], string> {
    const options = isFields(content) ? readOptions(content) : fail("precisa ser um objeto com as opções");
    return options.ok ? succeed([name, options.value]) : fail(`perfil "${name}": ${options.error}`);
}

function readOptions(fields: Fields): Result<ParsedOptions, string> {
    const texts = readFields(fields, OPTION_READERS);
    return texts.ok ? parseOptions(texts.value as OptionTexts, (name) => name) : texts;
}
