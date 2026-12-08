import { HEADER } from "./constants.js";
import type { FieldValue } from "./fields.js";
import { listConnectionOptions } from "./keep-alive.js";

// RFC 9110 §7.6.1: campos que descrevem só a conexão atual. Valem para um salto (cliente → proxy ou
// proxy → backend) e não podem ser repassados para o próximo.
const HOP_BY_HOP_FIELDS: ReadonlySet<string> = new Set([
    HEADER.CONNECTION,
    HEADER.PROXY_CONNECTION,
    HEADER.KEEP_ALIVE,
    HEADER.TE,
    HEADER.TRANSFER_ENCODING,
    HEADER.UPGRADE,
]);

// Além dos campos fixos, o Connection pode listar outros nomes que também são só desta conexão.
export function selectEndToEndFields<Value extends FieldValue>(headers: ReadonlyMap<string, Value>): Map<string, Value> {
    const hopByHopFields = listHopByHopFields(headers);
    return new Map([...headers].filter(([name]) => isEndToEndField(name, hopByHopFields)));
}

function listHopByHopFields(headers: ReadonlyMap<string, FieldValue>): ReadonlySet<string> {
    return new Set([...HOP_BY_HOP_FIELDS, ...listConnectionOptions(headers)]);
}

function isEndToEndField(name: string, hopByHopFields: ReadonlySet<string>): boolean {
    return !hopByHopFields.has(name);
}
