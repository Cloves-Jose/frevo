import { FREVO_MODE, type DashboardConfiguration, type ProxyConfiguration, type RouteConfiguration, type SizeLimits } from "@frevo/events";
import type { FrevoSettings, ProxyOptions } from "./config/resolve-settings.js";
import { SUPPORTED_METHODS } from "./http/constants.js";
import { MAX_HEAD_BYTES } from "./http/limits.js";
import { serializeAuthority } from "./proxy/backend-address.js";
import { listBackends, type ProxyRoute } from "./proxy/route.js";
import { optionalField } from "./shared/optional-field.js";

// A configuração ativa, como o painel a mostra: o que a linha de comando e o frevo.config.ts escolheram, com os padrões
// no resto.
export function describeConfiguration({ proxy, maxBodyBytes }: FrevoSettings): DashboardConfiguration {
    return {
        mode: proxy === undefined ? FREVO_MODE.APPLICATION : FREVO_MODE.PROXY,
        limits: describeLimits(maxBodyBytes),
        methods: SUPPORTED_METHODS,
        ...optionalField("proxy", proxy && describeProxy(proxy)),
    };
}

// O da cabeça é fixo: 16 KiB já é o padrão do Node.
function describeLimits(maxBodyBytes: number): SizeLimits {
    return { requestHeadBytes: MAX_HEAD_BYTES, requestBodyBytes: maxBodyBytes };
}

function describeProxy(proxy: ProxyOptions): ProxyConfiguration {
    return {
        backends: listBackends(proxy.routes).map(serializeAuthority),
        routes: proxy.routes.map(describeRoute),
        ...optionalField("strippedPrefix", proxy.rewritePath.strippedPrefix),
        ...optionalField("rateLimit", proxy.limitRate.limit),
        timeouts: proxy.timeouts,
        reuseConnections: proxy.reuseConnections,
        chaos: proxy.chaos,
    };
}

function describeRoute({ prefix, backends, strategy, rewriteTo }: ProxyRoute): RouteConfiguration {
    return { prefix, backends: backends.map(serializeAuthority), strategy, ...optionalField("rewriteTo", rewriteTo) };
}
