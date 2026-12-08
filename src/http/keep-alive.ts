import { CONNECTION_OPTION, HEADER, HTTP_VERSION } from "./constants.js";
import type { FieldValue } from "./fields.js";
import type { HttpRequest } from "./request.js";

const CONNECTION_OPTION_SEPARATOR = ",";
const NO_CONNECTION_OPTIONS = "";

// RFC 9112 §9.3: "close" sempre encerra; sem ele, HTTP/1.1 é persistente por padrão e HTTP/1.0 só com "keep-alive".
export function shouldKeepAlive(request: HttpRequest): boolean {
    const options = listConnectionOptions(request.headers);
    if (options.includes(CONNECTION_OPTION.CLOSE)) {
        return false;
    }
    if (request.version === HTTP_VERSION.V1_0) {
        return options.includes(CONNECTION_OPTION.KEEP_ALIVE);
    }

    return true;
}

// RFC 9110 §7.6.1: Connection é uma lista de opções separadas por vírgula, sem distinção entre maiúsculas e minúsculas.
export function listConnectionOptions(headers: ReadonlyMap<string, FieldValue>): string[] {
    const value = [headers.get(HEADER.CONNECTION) ?? NO_CONNECTION_OPTIONS].flat().join(CONNECTION_OPTION_SEPARATOR);
    return value.split(CONNECTION_OPTION_SEPARATOR).map((option) => option.trim().toLowerCase());
}
