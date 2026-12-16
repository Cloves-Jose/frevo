import { parseChaos } from "../chaos/chaos-settings.js";
import { parseBalancingStrategy } from "../proxy/load-balancer.js";
import { createPrefixStripper } from "../proxy/path-rewrite.js";
import { parseRateLimiting } from "../proxy/rate-limiter.js";
import { parseDuration } from "../shared/duration.js";
import { parseIpAddress } from "../shared/ip-address.js";
import { parseLogLevel } from "../shared/log-entry.js";
import { parseLogFormat } from "../shared/log-formats.js";
import { parsePort } from "../shared/port.js";
import { combineResults, fail, succeed, type Result } from "../shared/result.js";
import { parseMaxBody } from "./max-body.js";
import { parseRoutes, parseTargets, type RouteOptionsList, type RoutesTexts } from "./route-options.js";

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
    dashboardHost: parseIpAddress,
    logFormat: parseLogFormat,
    logLevel: parseLogLevel,
};
export const TARGETS = "targets";
export const ROUTES = "routes";
const BOTH_BACKEND_OPTIONS = 'Use targets ou routes, e não os dois: a rota "/" faz o papel do targets';

export type ValueName = keyof typeof VALUE_PARSERS;
export type OptionName = typeof TARGETS | typeof ROUTES | ValueName;
type ParsedValue<Name extends ValueName> = ReturnType<(typeof VALUE_PARSERS)[Name]> extends Result<infer Value, unknown> ? Value : never;

export const OPTION_NAMES: readonly OptionName[] = [TARGETS, ROUTES, ...(Object.keys(VALUE_PARSERS) as ValueName[])];

// As opções de uma fonte como ela as escreveu, só as que apareceram.
export type OptionTexts = { targets?: readonly string[]; routes?: RoutesTexts } & { [Name in ValueName]?: string };

// As mesmas, já interpretadas. Uma fonte sobrescreve a outra opção por opção, e os padrões só entram no fim. O targets
// vira a rota "/": assim, o --target substitui as rotas do arquivo, e não se soma a elas.
export type ParsedOptions = { routes?: RouteOptionsList } & { [Name in ValueName]?: ParsedValue<Name> };

// Como a fonte chama a opção, para o erro apontar onde corrigir: "--timeout", ou "timeout" no arquivo.
type NameOption = (name: OptionName) => string;
type ParsedEntry = readonly [name: keyof ParsedOptions, value: unknown];

export function parseOptions(texts: OptionTexts, nameOption: NameOption): Result<ParsedOptions, string> {
    const { targets, routes, ...values } = texts;
    if (targets !== undefined && routes !== undefined) {
        return fail(BOTH_BACKEND_OPTIONS);
    }

    const given = Object.entries(values) as [ValueName, string][];
    const parsedValues = given.map(([name, text]) => labelEntry(nameOption(name), name, VALUE_PARSERS[name](text)));
    const entries = combineResults([...parseBackendOption(texts, nameOption), ...parsedValues]);
    // Cada valor veio do interpretador do seu nome; o Object.fromEntries não sabe disso.
    return entries.ok ? succeed(Object.fromEntries(entries.value) as ParsedOptions) : entries;
}

function parseBackendOption({ targets, routes }: OptionTexts, nameOption: NameOption): Result<ParsedEntry, string>[] {
    if (targets !== undefined) {
        return [labelEntry(nameOption(TARGETS), ROUTES, parseTargets(targets))];
    }
    return routes === undefined ? [] : [labelEntry(nameOption(ROUTES), ROUTES, parseRoutes(routes))];
}

function labelEntry(label: string, name: keyof ParsedOptions, parsed: Result<unknown, string>): Result<ParsedEntry, string> {
    return parsed.ok ? succeed([name, parsed.value]) : fail(`${label}: ${parsed.error}`);
}
