import { parseBackendAddress, type BackendList } from "../proxy/backend-address.js";
import { parseBalancingStrategy, type BalancingStrategy } from "../proxy/load-balancer.js";
import { ROOT_PREFIX } from "../proxy/path-mapping.js";
import { parseRoutePrefix } from "../proxy/route.js";
import { labelText, type LocalizedText } from "../shared/localized-text.js";
import { isNonEmpty, type NonEmptyArray } from "../shared/non-empty-array.js";
import { optionalField } from "../shared/optional-field.js";
import { combineNamedResults, combineResults, fail, succeed, type Result } from "../shared/result.js";
import { isFields, readFields, readText, readTextList } from "./content-shapes.js";
import { CONFIG_MESSAGES } from "./messages.js";

// Uma rota como o arquivo a escreveu, e todas elas pelo prefixo.
export interface RouteTexts {
    targets?: readonly string[];
    balance?: string;
    rewriteTo?: string;
}
export type RoutesTexts = Readonly<Record<string, RouteTexts>>;

// Uma rota interpretada. Sem estratégia própria, vale a geral, que só é conhecida depois de juntar as fontes.
export interface RouteOptions {
    prefix: string;
    backends: BackendList;
    strategy?: BalancingStrategy;
    rewriteTo?: string;
}
export type RouteOptionsList = NonEmptyArray<RouteOptions>;

const ROUTE_READERS = { targets: readTextList, balance: readText, rewriteTo: readText };

// O formato do arquivo, conferido em execução: um objeto com uma rota em cada prefixo.
export function readRoutes(value: unknown): Result<RoutesTexts, LocalizedText> {
    if (!isFields(value)) {
        return fail(CONFIG_MESSAGES.routesAreNotObject);
    }

    const entries = combineResults(Object.entries(value).map(([prefix, route]) => readRoute(prefix, route)));
    return entries.ok ? succeed(Object.fromEntries(entries.value)) : entries;
}

function readRoute(prefix: string, value: unknown): Result<[string, RouteTexts], LocalizedText> {
    const route = isFields(value) ? readFields(value, ROUTE_READERS) : fail(CONFIG_MESSAGES.routeIsNotObject);
    return route.ok ? succeed([prefix, route.value as RouteTexts]) : fail(CONFIG_MESSAGES.inRoute(prefix, route.error));
}

// O targets sem rotas é um grupo só, para qualquer caminho.
export function parseTargets(texts: readonly string[]): Result<RouteOptionsList, LocalizedText> {
    const backends = parseBackends(texts);
    return backends.ok ? succeed([{ prefix: ROOT_PREFIX, backends: backends.value }]) : backends;
}

export function parseRoutes(texts: RoutesTexts): Result<RouteOptionsList, LocalizedText> {
    const routes = combineResults(Object.entries(texts).map(([prefix, route]) => parseRoute(prefix, route)));
    return routes.ok ? checkRoutes(routes.value) : routes;
}

function parseRoute(prefix: string, { targets = [], balance, rewriteTo }: RouteTexts): Result<RouteOptions, LocalizedText> {
    const route = combineNamedResults({
        prefix: parseRoutePrefix(prefix),
        backends: labelError("targets", parseBackends(targets)),
        strategy: labelError("balance", parseIfGiven(balance, parseBalancingStrategy)),
        rewriteTo: labelError("rewriteTo", parseIfGiven(rewriteTo, parseRoutePrefix)),
    });
    if (!route.ok) {
        return fail(CONFIG_MESSAGES.inRoute(prefix, route.error));
    }

    const { strategy, rewriteTo: replacement, ...required } = route.value;
    return succeed({ ...required, ...optionalField("strategy", strategy), ...optionalField("rewriteTo", replacement) });
}

function parseBackends(texts: readonly string[]): Result<BackendList, LocalizedText> {
    const backends = combineResults(texts.map(parseBackendAddress));
    if (!backends.ok) {
        return backends;
    }

    return isNonEmpty(backends.value) ? succeed(backends.value) : fail(CONFIG_MESSAGES.noBackends);
}

function parseIfGiven<Value>(text: string | undefined, parse: (text: string) => Result<Value, LocalizedText>): Result<Value | undefined, LocalizedText> {
    return text === undefined ? succeed(undefined) : parse(text);
}

// "/api" e "/api/" são chaves diferentes no objeto, mas a mesma rota: uma das duas nunca receberia nada.
function checkRoutes(routes: readonly RouteOptions[]): Result<RouteOptionsList, LocalizedText> {
    const prefixes = routes.map(({ prefix }) => prefix);
    const repeated = prefixes.find((prefix, index) => prefixes.indexOf(prefix) !== index);
    if (repeated !== undefined) {
        return fail(CONFIG_MESSAGES.repeatedRoute(repeated));
    }

    return isNonEmpty(routes) ? succeed(routes) : fail(CONFIG_MESSAGES.noRoutes);
}

function labelError<Value>(label: string, result: Result<Value, LocalizedText>): Result<Value, LocalizedText> {
    return result.ok ? result : fail(labelText(label, result.error));
}
