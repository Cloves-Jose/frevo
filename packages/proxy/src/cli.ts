import { parseArgs } from "node:util";
import { NO_CHAOS, parseChaos, type ChaosSettings } from "./chaos/chaos-settings.js";
import { DEFAULT_BACKEND_TIMEOUTS } from "./proxy/backend-exchange.js";
import { parseBackendAddress, type BackendAddress, type BackendList } from "./proxy/backend-address.js";
import { DEFAULT_BALANCING_STRATEGY, parseBalancingStrategy, type BalancingStrategy } from "./proxy/load-balancer.js";
import { createPrefixStripper, KEEP_PATH, type PathRewrite } from "./proxy/path-rewrite.js";
import { parseRateLimiting, UNLIMITED, type RateLimiting } from "./proxy/rate-limiter.js";
import { parseDuration } from "./shared/duration.js";
import { parseLogLevel, type LogLevel } from "./shared/log-entry.js";
import { parseLogFormat, type LogFormatName } from "./shared/log-formats.js";
import { DEFAULT_LOG_OPTIONS, type LogOptions } from "./shared/logger.js";
import { isNonEmpty } from "./shared/non-empty-array.js";
import { combineNamedResults, combineResults, fail, succeed, type Result } from "./shared/result.js";

const TARGET_OPTION = "target";
const STRIP_PREFIX_OPTION = "strip-prefix";
const BALANCE_OPTION = "balance";
const RATE_LIMIT_OPTION = "rate-limit";
const TIMEOUT_OPTION = "timeout";
const CHAOS_OPTION = "chaos";
const LOG_FORMAT_OPTION = "log-format";
const LOG_LEVEL_OPTION = "log-level";
// No modo estrito, o parseArgs lança uma exceção em inglês, com stack trace, para qualquer argumento fora do
// esperado. Sem ele, opções desconhecidas e argumentos soltos chegam como tokens e são recusados com uma mensagem de uso.
const PARSE_CONFIG = {
    // Repetido, o --target lista vários backends, e o frevo distribui as requisições entre eles.
    options: {
        [TARGET_OPTION]: { type: "string", multiple: true },
        [STRIP_PREFIX_OPTION]: { type: "string" },
        [BALANCE_OPTION]: { type: "string" },
        [RATE_LIMIT_OPTION]: { type: "string" },
        [TIMEOUT_OPTION]: { type: "string" },
        [CHAOS_OPTION]: { type: "string" },
        [LOG_FORMAT_OPTION]: { type: "string" },
        [LOG_LEVEL_OPTION]: { type: "string" },
    },
    strict: false,
    allowPositionals: true,
    tokens: true,
} as const;
const KNOWN_OPTIONS: ReadonlySet<string> = new Set(Object.keys(PARSE_CONFIG.options));
const OPTION_TOKEN_KIND = "option";
const USAGE =
    `Uso: frevo [--${TARGET_OPTION} <endereço do backend>... [--${STRIP_PREFIX_OPTION} <prefixo>] ` +
    `[--${BALANCE_OPTION} round-robin|least-connections] [--${RATE_LIMIT_OPTION} <requisições>/s|m] ` +
    `[--${TIMEOUT_OPTION} <duração>] [--${CHAOS_OPTION} latency=<duração>[,jitter=<duração>]]] [--${LOG_FORMAT_OPTION} text|json] [--${LOG_LEVEL_OPTION} debug|info|warn|error], ` +
    `por exemplo: frevo --${TARGET_OPTION} localhost:3000 --${TARGET_OPTION} localhost:3001 --${STRIP_PREFIX_OPTION} /api`;
// Opções que descrevem como encaminhar: sem backend, não há o que encaminhar.
const PROXY_ONLY_OPTIONS = [STRIP_PREFIX_OPTION, BALANCE_OPTION, RATE_LIMIT_OPTION, TIMEOUT_OPTION, CHAOS_OPTION] as const;
const SERVE_APPLICATION: ServingChoice = {};
// Sem --strip-prefix, o caminho segue como o cliente pediu.
const PATH_REWRITE_READER: OptionReader<PathRewrite> = { option: STRIP_PREFIX_OPTION, absent: KEEP_PATH, parse: createPrefixStripper };
const STRATEGY_READER: OptionReader<BalancingStrategy> = {
    option: BALANCE_OPTION,
    absent: DEFAULT_BALANCING_STRATEGY,
    parse: parseBalancingStrategy,
};
const RATE_LIMITING_READER: OptionReader<RateLimiting> = { option: RATE_LIMIT_OPTION, absent: UNLIMITED, parse: parseRateLimiting };
const RESPONSE_TIMEOUT_READER: OptionReader<number> = {
    option: TIMEOUT_OPTION,
    absent: DEFAULT_BACKEND_TIMEOUTS.responseMs,
    parse: parseDuration,
};
const CHAOS_READER: OptionReader<ChaosSettings> = { option: CHAOS_OPTION, absent: NO_CHAOS, parse: parseChaos };
const LOG_FORMAT_READER: OptionReader<LogFormatName> = { option: LOG_FORMAT_OPTION, absent: DEFAULT_LOG_OPTIONS.format, parse: parseLogFormat };
const LOG_LEVEL_READER: OptionReader<LogLevel> = { option: LOG_LEVEL_OPTION, absent: DEFAULT_LOG_OPTIONS.level, parse: parseLogLevel };
const NO_TARGETS: readonly OptionValue[] = [];

export interface ProxyOptions {
    backends: BackendList;
    strategy: BalancingStrategy;
    rewritePath: PathRewrite;
    limitRate: RateLimiting;
    // Quanto esperar a resposta do backend. Mais longo, por exemplo, para depurar o backend parado num breakpoint.
    responseTimeoutMs: number;
    chaos: ChaosSettings;
}

// Sem proxy, o frevo atende as rotas da própria aplicação. O log vale para os dois modos.
export interface CommandLine {
    proxy?: ProxyOptions;
    log: LogOptions;
}

type ServingChoice = Omit<CommandLine, "log">;

type ParsedArguments = ReturnType<typeof parseArgs<typeof PARSE_CONFIG>>;
type ParsedValues = ParsedArguments["values"];
type ArgumentToken = ParsedArguments["tokens"][number];
type OptionToken = Extract<ArgumentToken, { kind: typeof OPTION_TOKEN_KIND }>;
type OptionValue = NonNullable<ParsedValues[typeof STRIP_PREFIX_OPTION]>;
type ProxyOnlyOption = (typeof PROXY_ONLY_OPTIONS)[number];
type ValuedOption = ProxyOnlyOption | typeof LOG_FORMAT_OPTION | typeof LOG_LEVEL_OPTION;

// Uma opção com valor: o valor quando ela não aparece (o padrão sensato) e como interpretar o texto quando aparece.
interface OptionReader<Value> {
    option: ValuedOption;
    absent: Value;
    parse: (text: string) => Result<Value, string>;
}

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

    return readCommandLine(values);
}

function readArguments(args: string[]): ParsedArguments {
    return parseArgs({ ...PARSE_CONFIG, args });
}

function isUnknownOption(token: ArgumentToken): token is OptionToken {
    return token.kind === OPTION_TOKEN_KIND && !KNOWN_OPTIONS.has(token.name);
}

function readCommandLine(values: ParsedValues): Result<CommandLine, string> {
    const parts = combineNamedResults({ serving: chooseServing(values), log: readLogOptions(values) });
    return parts.ok ? succeed({ ...parts.value.serving, log: parts.value.log }) : parts;
}

function chooseServing(values: ParsedValues): Result<ServingChoice, string> {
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

function serveApplication(values: ParsedValues): Result<ServingChoice, string> {
    const proxyOnlyOption = PROXY_ONLY_OPTIONS.find((option) => values[option] !== undefined);
    return proxyOnlyOption === undefined ? succeed(SERVE_APPLICATION) : fail(describeOptionWithoutTarget(proxyOnlyOption));
}

function describeOptionWithoutTarget(option: string): string {
    return `O --${option} só vale para um backend: informe também o --${TARGET_OPTION}. ${USAGE}`;
}

function parseProxyOptions(backends: BackendList, values: ParsedValues): Result<ServingChoice, string> {
    const options = combineNamedResults({
        rewritePath: readOption(values, PATH_REWRITE_READER),
        strategy: readOption(values, STRATEGY_READER),
        limitRate: readOption(values, RATE_LIMITING_READER),
        responseTimeoutMs: readOption(values, RESPONSE_TIMEOUT_READER),
        chaos: readOption(values, CHAOS_READER),
    });
    return options.ok ? succeed({ proxy: { backends, ...options.value } }) : options;
}

function readLogOptions(values: ParsedValues): Result<LogOptions, string> {
    return combineNamedResults({ format: readOption(values, LOG_FORMAT_READER), level: readOption(values, LOG_LEVEL_READER) });
}

function readOption<Value>(values: ParsedValues, reader: OptionReader<Value>): Result<Value, string> {
    const value = values[reader.option];
    if (value === undefined) {
        return succeed(reader.absent);
    }

    const text = requireText(reader.option, value);
    return text.ok ? reader.parse(text.value) : text;
}

// Fora do modo estrito, uma opção sem valor chega como true, e não como texto.
function requireText(option: string, value: OptionValue): Result<string, string> {
    return typeof value === "string" ? succeed(value) : fail(`Falta o valor depois de --${option}. ${USAGE}`);
}
