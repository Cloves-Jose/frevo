import { CONNECTION_OPTION, HEADER, HTTP_VERSION } from "./constants.js";
import type { FieldValue } from "./fields.js";

const CONNECTION_OPTION_SEPARATOR = ",";
const NO_CONNECTION_OPTIONS = "";
// Keep-Alive: timeout=5, max=100. O campo nunca entrou na norma do HTTP/1.1, mas vários servidores o enviam.
const KEEP_ALIVE_TIMEOUT_PATTERN = /(?:^|[,\s])timeout=(?<seconds>\d+)/i;
const MS_PER_SECOND = 1_000;

// O que uma requisição ou uma resposta diz sobre a conexão por onde veio.
export interface PersistenceSignals {
    version: string;
    headers: ReadonlyMap<string, string>;
}

// RFC 9112 §9.3: "close" sempre encerra; sem ele, HTTP/1.1 é persistente por padrão e HTTP/1.0 só com "keep-alive".
export function shouldKeepAlive({ version, headers }: PersistenceSignals): boolean {
    const options = listConnectionOptions(headers);
    if (options.includes(CONNECTION_OPTION.CLOSE)) {
        return false;
    }
    if (version === HTTP_VERSION.V1_0) {
        return options.includes(CONNECTION_OPTION.KEEP_ALIVE);
    }

    return true;
}

// Quanto tempo quem enviou a mensagem promete manter a conexão parada aberta, se disser.
export function findKeepAliveTimeoutMs(headers: ReadonlyMap<string, string>): number | undefined {
    const seconds = KEEP_ALIVE_TIMEOUT_PATTERN.exec(headers.get(HEADER.KEEP_ALIVE) ?? NO_CONNECTION_OPTIONS)?.groups?.seconds;
    return seconds === undefined ? undefined : Number(seconds) * MS_PER_SECOND;
}

// RFC 9110 §7.6.1: Connection é uma lista de opções separadas por vírgula, sem distinção entre maiúsculas e minúsculas.
export function listConnectionOptions(headers: ReadonlyMap<string, FieldValue>): string[] {
    const value = [headers.get(HEADER.CONNECTION) ?? NO_CONNECTION_OPTIONS].flat().join(CONNECTION_OPTION_SEPARATOR);
    return value.split(CONNECTION_OPTION_SEPARATOR).map((option) => option.trim().toLowerCase());
}
