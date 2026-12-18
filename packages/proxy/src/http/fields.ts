import { combineResults, succeed, type Result } from "../shared/result.js";
import { FIELD_NAME_TERMINATOR, NOT_FOUND_INDEX } from "./constants.js";
import { HTTP_MESSAGES } from "./messages.js";
import { failWith, type ProtocolError } from "./parse-result.js";
import { decodeForMessage } from "./received-text.js";
import { STATUS_CODE } from "./status.js";

const HEADER_VALUE_JOINER = ", ";
// RFC 9110 §5.6.2: token, o conjunto de caracteres permitido em nomes de campo e em métodos.
const TOKEN_PATTERN = /^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/;

export interface HeaderField {
    name: string;
    value: string;
}

// Um valor por linha de cabeçalho, quando o campo não pode ser combinado numa lista (ex.: Set-Cookie).
export type FieldValue = string | readonly string[];

export function isToken(text: string): boolean {
    return TOKEN_PATTERN.test(text);
}

// RFC 9112 §5: requisições e respostas usam a mesma sintaxe de campos depois da primeira linha.
export function parseHeaderLines(lines: string[]): Result<HeaderField[], ProtocolError> {
    return combineResults(lines.map(parseHeaderLine));
}

export function combineFields(fields: HeaderField[]): Map<string, string> {
    const headers = new Map<string, string>();
    for (const field of fields) {
        addHeader(headers, field);
    }

    return headers;
}

// Sem combinar os valores: quem repassa uma mensagem precisa que cada linha saia como chegou. O Set-Cookie,
// por exemplo, não sobrevive à combinação por vírgula (RFC 9110 §5.3), pois a própria data de expiração tem vírgula.
export function groupFields(fields: HeaderField[]): Map<string, string[]> {
    const groups = new Map<string, string[]>();
    for (const field of fields) {
        groups.set(field.name, [...(groups.get(field.name) ?? []), field.value]);
    }

    return groups;
}

function parseHeaderLine(line: string): Result<HeaderField, ProtocolError> {
    const separatorIndex = line.indexOf(FIELD_NAME_TERMINATOR);
    if (separatorIndex === NOT_FOUND_INDEX) {
        return failWith(STATUS_CODE.BAD_REQUEST, HTTP_MESSAGES.headerWithoutColon(decodeForMessage(line)));
    }

    const name = line.slice(0, separatorIndex);
    // RFC 9112 §5.1: espaço entre o nome e ":" deve ser rejeitado, pois abre brecha para request smuggling.
    if (!isToken(name)) {
        return failWith(STATUS_CODE.BAD_REQUEST, HTTP_MESSAGES.invalidHeaderName(decodeForMessage(name)));
    }

    const value = line.slice(separatorIndex + FIELD_NAME_TERMINATOR.length).trim();
    return succeed({ name: name.toLowerCase(), value });
}

// RFC 9110 §5.3: um campo repetido equivale a uma única lista de valores separados por vírgula.
function addHeader(headers: Map<string, string>, field: HeaderField): void {
    const existingValue = headers.get(field.name);
    const combinedValue = existingValue === undefined ? field.value : existingValue + HEADER_VALUE_JOINER + field.value;

    headers.set(field.name, combinedValue);
}
