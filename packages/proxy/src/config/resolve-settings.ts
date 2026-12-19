import { FALLBACK_LOCALE, type Locale } from "@frevo/events";
import { NO_CHAOS, type ChaosSettings } from "../chaos/chaos-settings.js";
import { DEFAULT_DASHBOARD_SETTINGS } from "../dashboard/dashboard-server.js";
import { MAX_BODY_BYTES } from "../http/limits.js";
import { DEFAULT_BACKEND_TIMEOUTS, type BackendTimeouts } from "../proxy/backend-exchange.js";
import { DEFAULT_BALANCING_STRATEGY, type BalancingStrategy } from "../proxy/load-balancer.js";
import { KEEP_PATH, type PathRewrite } from "../proxy/path-rewrite.js";
import { UNLIMITED, type RateLimiting } from "../proxy/rate-limiter.js";
import type { RouteList } from "../proxy/route.js";
import type { LocalizedText } from "../shared/localized-text.js";
import { DEFAULT_LOG_OPTIONS, type LogOptions } from "../shared/logger.js";
import { optionalField } from "../shared/optional-field.js";
import { fail, succeed, type Result } from "../shared/result.js";
import { CONFIG_MESSAGES } from "./messages.js";
import { nameForPeople } from "./option-flags.js";
import type { ParsedOptions, ValueName } from "./options.js";
import type { RouteOptionsList } from "./route-options.js";

export interface ProxyOptions {
    routes: RouteList;
    rewritePath: PathRewrite;
    limitRate: RateLimiting;
    timeouts: BackendTimeouts;
    reuseConnections: boolean;
    chaos: ChaosSettings;
}

export interface Ports {
    frevo: number;
    dashboard: number;
}

// Tudo o que a partida precisa, já com os padrões. Sem proxy, o frevo atende as rotas da própria aplicação; o resto vale
// para os dois modos.
export interface FrevoSettings {
    proxy?: ProxyOptions;
    log: LogOptions;
    // O do log e das respostas de erro.
    locale: Locale;
    ports: Ports;
    dashboardHost: string;
    maxBodyBytes: number;
}

const DEFAULT_PORT = 8080;
// Opções que descrevem como encaminhar: sem backend, não há o que encaminhar.
const PROXY_ONLY_OPTIONS: readonly ValueName[] = ["stripPrefix", "balance", "rateLimit", "timeout", "connectTimeout", "reuseConnections", "chaos"];

// Da fonte mais fraca para a mais forte: cada opção vale pela última que a declarou, e o padrão preenche o resto.
export function resolveSettings(sources: readonly ParsedOptions[]): Result<FrevoSettings, LocalizedText> {
    const options: ParsedOptions = Object.assign({}, ...sources);
    const orphan = findOptionWithoutTarget(options);
    if (orphan !== undefined) {
        return fail(CONFIG_MESSAGES.optionWithoutTarget(nameForPeople(orphan)));
    }

    const ports = { frevo: options.port ?? DEFAULT_PORT, dashboard: options.dashboardPort ?? DEFAULT_DASHBOARD_SETTINGS.port };
    return ports.frevo === ports.dashboard ? fail(CONFIG_MESSAGES.samePort(ports.frevo)) : succeed(completeSettings(options, ports));
}

function findOptionWithoutTarget(options: ParsedOptions): ValueName | undefined {
    return options.routes === undefined ? PROXY_ONLY_OPTIONS.find((name) => options[name] !== undefined) : undefined;
}

function completeSettings(options: ParsedOptions, ports: Ports): FrevoSettings {
    const locale = options.lang ?? FALLBACK_LOCALE;
    return {
        ...optionalField("proxy", options.routes && completeProxy(options, options.routes)),
        log: { format: options.logFormat ?? DEFAULT_LOG_OPTIONS.format, level: options.logLevel ?? DEFAULT_LOG_OPTIONS.level, locale },
        locale,
        ports,
        dashboardHost: options.dashboardHost ?? DEFAULT_DASHBOARD_SETTINGS.host,
        maxBodyBytes: options.maxBody ?? MAX_BODY_BYTES,
    };
}

function completeProxy(options: ParsedOptions, routes: RouteOptionsList): ProxyOptions {
    return {
        routes: completeRoutes(routes, options.balance ?? DEFAULT_BALANCING_STRATEGY),
        rewritePath: options.stripPrefix ?? KEEP_PATH,
        limitRate: options.rateLimit ?? UNLIMITED,
        timeouts: {
            connectMs: options.connectTimeout ?? DEFAULT_BACKEND_TIMEOUTS.connectMs,
            responseMs: options.timeout ?? DEFAULT_BACKEND_TIMEOUTS.responseMs,
        },
        reuseConnections: options.reuseConnections ?? true,
        chaos: options.chaos ?? NO_CHAOS,
    };
}

// A estratégia da rota, a mais específica, vale sobre a geral, venha esta do arquivo ou da linha de comando.
function completeRoutes([first, ...rest]: RouteOptionsList, strategy: BalancingStrategy): RouteList {
    return [{ strategy, ...first }, ...rest.map((route) => ({ strategy, ...route }))];
}
