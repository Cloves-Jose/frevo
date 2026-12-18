import { findLocale, type Locale } from "@frevo/events";
import { parseArgs } from "node:util";
import { USAGE } from "./cli-messages.js";
import type { ConfigChoice } from "./config/config-file.js";
import { CONFIG_FLAG, nameForPeople, OPTION_FLAGS, PROFILE_FLAG } from "./config/option-flags.js";
import { parseOptions, TARGETS, type OptionTexts, type ParsedOptions } from "./config/options.js";
import { FREVO_MESSAGES } from "./messages.js";
import type { LocalizedText } from "./shared/localized-text.js";
import { optionalField } from "./shared/optional-field.js";
import { fail, succeed, type Result } from "./shared/result.js";

const KNOWN_FLAGS: readonly string[] = [...Object.values(OPTION_FLAGS), CONFIG_FLAG, PROFILE_FLAG];
// No modo estrito, o parseArgs lança uma exceção em inglês, com stack trace, para qualquer argumento fora do
// esperado. Sem ele, opções desconhecidas e argumentos soltos chegam como tokens e são recusados com uma mensagem de uso.
const PARSE_CONFIG = {
    options: Object.fromEntries(KNOWN_FLAGS.map((flag) => [flag, { type: "string" as const }])),
    strict: false,
    allowPositionals: true,
    tokens: true,
} as const;
const OPTION_TOKEN_KIND = "option";

// As opções ditas na linha de comando, que valem sobre as do frevo.config.ts, e a escolha do arquivo e do perfil.
export interface CommandLine {
    options: ParsedOptions;
    config: ConfigChoice;
}

type ArgumentToken = ReturnType<typeof parseArgs<typeof PARSE_CONFIG>>["tokens"][number];
type OptionToken = Extract<ArgumentToken, { kind: typeof OPTION_TOKEN_KIND }>;
// Os valores de cada opção, na ordem em que apareceram: só o --target aproveita mais de um.
type FlagValues = ReadonlyMap<string, readonly string[]>;

// Um erro de digitação na linha de comando é esperado, não uma falha do programa: vira uma mensagem de uso.
export function parseCommandLine(args: string[]): Result<CommandLine, LocalizedText> {
    const { positionals, tokens } = parseArgs({ ...PARSE_CONFIG, args });
    const flags = tokens.filter(isOptionToken);
    const mistake = describeUnknownFlag(flags) ?? describeUnexpectedArgument(positionals) ?? describeMissingValue(flags);
    return mistake === undefined ? readFlags(collectValues(flags)) : fail(mistake);
}

// O idioma pedido, mesmo com um erro no resto da linha: a mensagem sobre ele já sai nesse idioma.
export function findRequestedLocale(args: string[]): Locale | undefined {
    const { tokens } = parseArgs({ ...PARSE_CONFIG, args });
    const requested = collectValues(tokens.filter(isOptionToken)).get(OPTION_FLAGS.lang)?.at(-1);
    return requested === undefined ? undefined : findLocale(requested);
}

function isOptionToken(token: ArgumentToken): token is OptionToken {
    return token.kind === OPTION_TOKEN_KIND;
}

function describeUnknownFlag(flags: readonly OptionToken[]): LocalizedText | undefined {
    const unknown = flags.find(({ name }) => !KNOWN_FLAGS.includes(name));
    return unknown && FREVO_MESSAGES.unknownFlag(unknown.rawName, USAGE);
}

function describeUnexpectedArgument([unexpected]: readonly string[]): LocalizedText | undefined {
    return unexpected === undefined ? undefined : FREVO_MESSAGES.unexpectedArgument(unexpected);
}

function describeMissingValue(flags: readonly OptionToken[]): LocalizedText | undefined {
    const incomplete = flags.find(({ value }) => value === undefined);
    return incomplete && FREVO_MESSAGES.missingValue(incomplete.name, USAGE);
}

function collectValues(flags: readonly OptionToken[]): FlagValues {
    const tokensByName = Map.groupBy(flags, ({ name }) => name);
    return new Map([...tokensByName].map(([name, tokens]) => [name, tokens.flatMap(({ value }) => value ?? [])]));
}

function readFlags(values: FlagValues): Result<CommandLine, LocalizedText> {
    const options = parseOptions(collectTexts(values), nameForPeople);
    const config = {
        ...optionalField("configPath", values.get(CONFIG_FLAG)?.at(-1)),
        ...optionalField("profile", values.get(PROFILE_FLAG)?.at(-1)),
    };
    return options.ok ? succeed({ options: options.value, config }) : options;
}

// Uma opção repetida vale pela última vez, como em outras ferramentas; o --target repetido lista vários backends.
function collectTexts(values: FlagValues): OptionTexts {
    const given = Object.entries(OPTION_FLAGS).filter(([, flag]) => values.has(flag));
    return Object.fromEntries(given.map(([name, flag]) => [name, name === TARGETS ? values.get(flag) : values.get(flag)?.at(-1)]));
}
