import { FREVO_MODE, type DashboardConfiguration, type ProxyConfiguration, type SizeLimits } from "@frevo/events";
import type { ProxyOptions } from "./cli.js";
import { SUPPORTED_METHODS } from "./http/constants.js";
import { MAX_BODY_BYTES, MAX_HEAD_BYTES } from "./http/limits.js";
import { serializeAuthority } from "./proxy/backend-address.js";
import { DEFAULT_BACKEND_TIMEOUTS } from "./proxy/backend-exchange.js";
import { optionalField } from "./shared/optional-field.js";

// Fixos na v1: valem para os dois modos.
const SIZE_LIMITS: SizeLimits = { requestHeadBytes: MAX_HEAD_BYTES, requestBodyBytes: MAX_BODY_BYTES };

// A configuração ativa, como o painel a mostra: o que a linha de comando escolheu, com os padrões no resto.
export function describeApplicationConfiguration(): DashboardConfiguration {
    return { mode: FREVO_MODE.APPLICATION, limits: SIZE_LIMITS, methods: SUPPORTED_METHODS };
}

export function describeProxyConfiguration(proxy: ProxyOptions): DashboardConfiguration {
    return { mode: FREVO_MODE.PROXY, limits: SIZE_LIMITS, methods: SUPPORTED_METHODS, proxy: describeProxy(proxy) };
}

function describeProxy(proxy: ProxyOptions): ProxyConfiguration {
    return {
        backends: proxy.backends.map(serializeAuthority),
        strategy: proxy.strategy,
        ...optionalField("strippedPrefix", proxy.rewritePath.strippedPrefix),
        ...optionalField("rateLimit", proxy.limitRate.limit),
        // O prazo de conexão é fixo na v1; o de resposta vem do --timeout.
        timeouts: { connectMs: DEFAULT_BACKEND_TIMEOUTS.connectMs, responseMs: proxy.responseTimeoutMs },
        chaos: proxy.chaos,
    };
}
