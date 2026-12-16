import { parseChaos } from "../chaos/chaos-settings.js";
import { parseBackendAddress, type BackendList } from "../proxy/backend-address.js";
import { parseBalancingStrategy } from "../proxy/load-balancer.js";
import { createPrefixStripper } from "../proxy/path-rewrite.js";
import { parseRateLimiting } from "../proxy/rate-limiter.js";
import { parseDuration } from "../shared/duration.js";
import { parseLogLevel } from "../shared/log-entry.js";
import { parseLogFormat } from "../shared/log-formats.js";
import { isNonEmpty } from "../shared/non-empty-array.js";
import { parsePort } from "../shared/port.js";
import { combineResults, fail, succeed, type Result } from "../shared/result.js";
import { parseMaxBody } from "./max-body.js";

// Como interpretar cada opção, venha ela da linha de comando ou do frevo.config.ts: a mesma leitura e os mesmos erros.
// Os nomes são os do arquivo.
const VALUE_PARSERS = {
    stripPrefix: createPrefixStripper,
    balance: parseBalancingStrategy,
    rateLimit: parseRateLimiting,
    timeout: parseDuration,
    connectTimeout: parseDuration,
    maxBody: parseMaxBody,
    chaos: parseChaos,
    port: parsePort,
    dashboardPort: parsePort,
    logFormat: parseLogFormat,
    logLevel: parseLogLevel,
};
export const TARGETS = "targets";

export type ValueName = keyof typeof VALUE_PARSERS;
export type OptionName = typeof TARGETS | ValueName;
type ParsedValue<Name extends ValueName> = ReturnType<(typeof VALUE_PARSERS)[Name]> extends Result<infer Value, unknown> ? Value : never;

export const OPTION_NAMES: readonly OptionName[] = [TARGETS, ...(Object.keys(VALUE_PARSERS) as ValueName[])];

// As opções de uma fonte como ela as escreveu, só as que apareceram.
export type OptionTexts = { targets?: readonly string[] } & { [Name in ValueName]?: string };

// As mesmas, já interpretadas. Uma fonte sobrescreve a outra opção por opção, e os padrões só entram no fim.
export type ParsedOptions = { targets?: BackendList } & { [Name in ValueName]?: ParsedValue<Name> };

// Como a fonte chama a opção, para o erro apontar onde corrigir: "--timeout", ou "timeout" no arquivo.
type NameOption = (name: OptionName) => string;
type ParsedEntry = readonly [name: OptionName, value: unknown];

export function parseOptions(texts: OptionTexts, nameOption: NameOption): Result<ParsedOptions, string> {
    const given = Object.entries(texts) as [OptionName, string | readonly string[]][];
    const entries = combineResults(given.map(([name, value]) => labelEntry(name, parseValue(name, value), nameOption)));
    // Cada valor veio do interpretador do seu nome; o Object.fromEntries não sabe disso.
    return entries.ok ? succeed(Object.fromEntries(entries.value) as ParsedOptions) : entries;
}

export function isOptionName(name: string): name is OptionName {
    return name === TARGETS || Object.hasOwn(VALUE_PARSERS, name);
}

function parseValue(name: OptionName, value: string | readonly string[]): Result<unknown, string> {
    return name === TARGETS ? parseTargets([value].flat()) : VALUE_PARSERS[name](String(value));
}

function labelEntry(name: OptionName, parsed: Result<unknown, string>, nameOption: NameOption): Result<ParsedEntry, string> {
    return parsed.ok ? succeed([name, parsed.value]) : fail(`${nameOption(name)}: ${parsed.error}`);
}

function parseTargets(texts: readonly string[]): Result<BackendList, string> {
    const backends = combineResults(texts.map(parseBackendAddress));
    if (!backends.ok) {
        return backends;
    }

    return isNonEmpty(backends.value) ? succeed(backends.value) : fail("Informe pelo menos um backend, como localhost:3000");
}
