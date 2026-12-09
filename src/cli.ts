import { parseArgs } from "node:util";
import { parseBackendAddress, type BackendAddress } from "./proxy/backend-address.js";
import type { BackendList } from "./proxy/load-balancer.js";
import { createPrefixStripper, KEEP_PATH, type PathRewrite } from "./proxy/path-rewrite.js";
import { isNonEmpty } from "./shared/non-empty-array.js";
import { combineResults, fail, succeed, type Result } from "./shared/result.js";

const TARGET_OPTION = "target";
const STRIP_PREFIX_OPTION = "strip-prefix";
// No modo estrito, o parseArgs lança uma exceção em inglês, com stack trace, para qualquer argumento fora do
// esperado. Sem ele, opções desconhecidas e argumentos soltos chegam como tokens e são recusados com uma mensagem de uso.
const PARSE_CONFIG = {
    // Repetido, o --target lista vários backends, e o frevo distribui as requisições entre eles.
    options: { [TARGET_OPTION]: { type: "string", multiple: true }, [STRIP_PREFIX_OPTION]: { type: "string" } },
    strict: false,
    allowPositionals: true,
    tokens: true,
} as const;
const KNOWN_OPTIONS: ReadonlySet<string> = new Set(Object.keys(PARSE_CONFIG.options));
const OPTION_TOKEN_KIND = "option";
const USAGE =
    `Uso: frevo [--${TARGET_OPTION} <endereço do backend>... [--${STRIP_PREFIX_OPTION} <prefixo>]], ` +
    `por exemplo: frevo --${TARGET_OPTION} localhost:3000 --${TARGET_OPTION} localhost:3001 --${STRIP_PREFIX_OPTION} /api`;
const STRIP_PREFIX_WITHOUT_TARGET = `O --${STRIP_PREFIX_OPTION} só vale para um backend: informe também o --${TARGET_OPTION}. ${USAGE}`;
const SERVE_APPLICATION: CommandLine = {};
const NO_TARGETS: readonly OptionValue[] = [];

export interface ProxyOptions {
    backends: BackendList;
    rewritePath: PathRewrite;
}

// Sem proxy, o frevo atende as rotas da própria aplicação.
export interface CommandLine {
    proxy?: ProxyOptions;
}

type ParsedArguments = ReturnType<typeof parseArgs<typeof PARSE_CONFIG>>;
type ParsedValues = ParsedArguments["values"];
type ArgumentToken = ParsedArguments["tokens"][number];
type OptionToken = Extract<ArgumentToken, { kind: typeof OPTION_TOKEN_KIND }>;
type OptionValue = NonNullable<ParsedValues[typeof STRIP_PREFIX_OPTION]>;

// Um erro de digitação na linha de comando é esperado, não uma falha do programa: vira uma mensagem de uso.
export function parseCommandLine(args: string[]): Result<CommandLine, string> {
    const { values, positionals, tokens } = readArguments(args);
    const unknownOption = tokens.find(isUnknownOption);
    if (unknownOption !== undefined) {
        return fail(`Opção desconhecida: "${unknownOption.rawName}". ${USAGE}`);
    }
    const [unexpectedArgument] = positionals;
    if (unexpectedArgument !== undefined) {
        return fail(`Argumento inesperado: "${unexpectedArgument}". Para encaminhar a um backend, use --${TARGET_OPTION} ${unexpectedArgument}`);
    }

    return chooseMode(values);
}

function readArguments(args: string[]): ParsedArguments {
    return parseArgs({ ...PARSE_CONFIG, args });
}

function isUnknownOption(token: ArgumentToken): token is OptionToken {
    return token.kind === OPTION_TOKEN_KIND && !KNOWN_OPTIONS.has(token.name);
}

function chooseMode(values: ParsedValues): Result<CommandLine, string> {
    const backends = parseBackends(values[TARGET_OPTION] ?? NO_TARGETS);
    if (!backends.ok) {
        return backends;
    }

    return isNonEmpty(backends.value) ? parseProxyOptions(backends.value, values) : serveApplication(values);
}

function parseBackends(targets: readonly OptionValue[]): Result<BackendAddress[], string> {
    return combineResults(targets.map(parseBackend));
}

function parseBackend(target: OptionValue): Result<BackendAddress, string> {
    const text = requireText(TARGET_OPTION, target);
    return text.ok ? parseBackendAddress(text.value) : text;
}

function serveApplication(values: ParsedValues): Result<CommandLine, string> {
    return values[STRIP_PREFIX_OPTION] === undefined ? succeed(SERVE_APPLICATION) : fail(STRIP_PREFIX_WITHOUT_TARGET);
}

function parseProxyOptions(backends: BackendList, values: ParsedValues): Result<CommandLine, string> {
    const rewritePath = parsePathRewrite(values[STRIP_PREFIX_OPTION]);
    return rewritePath.ok ? succeed({ proxy: { backends, rewritePath: rewritePath.value } }) : rewritePath;
}

// Sem --strip-prefix, o caminho segue como o cliente pediu.
function parsePathRewrite(stripPrefix: OptionValue | undefined): Result<PathRewrite, string> {
    if (stripPrefix === undefined) {
        return succeed(KEEP_PATH);
    }

    const text = requireText(STRIP_PREFIX_OPTION, stripPrefix);
    return text.ok ? createPrefixStripper(text.value) : text;
}

// Fora do modo estrito, uma opção sem valor chega como true, e não como texto.
function requireText(option: string, value: OptionValue): Result<string, string> {
    return typeof value === "string" ? succeed(value) : fail(`Falta o valor depois de --${option}. ${USAGE}`);
}
