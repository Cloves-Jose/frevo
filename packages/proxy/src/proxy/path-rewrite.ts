import { HEADER } from "../http/constants.js";
import type { OutgoingRequest } from "../http/outgoing-request.js";
import type { LocalizedText } from "../shared/localized-text.js";
import { succeed, type Result } from "../shared/result.js";
import { mapPath, ROOT_PREFIX, type PathMapping } from "./path-mapping.js";
import { parsePathPrefix } from "./path-prefix.js";

// Decidida uma vez, na partida: o handler só a aplica, sem perguntar a cada requisição se há reescrita. O prefixo
// removido acompanha a função, para a configuração mostrada no painel.
export type PathRewrite = ((request: OutgoingRequest) => OutgoingRequest) & { readonly strippedPrefix?: string };

export const KEEP_PATH: PathRewrite = (request) => request;

// O caso comum em desenvolvimento: o front chama /api/... no mesmo endereço, e o backend não conhece o /api.
export function createPrefixStripper(text: string): Result<PathRewrite, LocalizedText> {
    const prefix = parsePathPrefix(text);
    return prefix.ok ? succeed(stripPrefix(prefix.value)) : prefix;
}

// O rewriteTo de uma rota. Trocar por "/" é remover.
export function createPathReplacer(mapping: PathMapping): PathRewrite {
    if (mapping.from === mapping.to) {
        return KEEP_PATH;
    }
    return mapping.to === ROOT_PREFIX ? stripPrefix(mapping.from) : (request) => ({ ...request, target: mapPath(request.target, mapping) });
}

// Uma requisição fora do prefixo segue sem mudança. Com ele, o backend recebe o caminho sem o prefixo e, em
// X-Forwarded-Prefix, o que foi removido, para montar links que voltem a passar pelo proxy. Só a remoção o envia: um
// framework que o conhece o põe na frente do próprio caminho, e com outro prefixo no lugar o link sairia errado.
function stripPrefix(prefix: string): PathRewrite {
    const strip = (request: OutgoingRequest): OutgoingRequest => {
        const target = mapPath(request.target, { from: prefix, to: ROOT_PREFIX });
        const headers = new Map([...request.headers, [HEADER.X_FORWARDED_PREFIX, prefix]]);
        return target === request.target ? request : { ...request, target, headers };
    };
    return Object.assign(strip, { strippedPrefix: prefix });
}
