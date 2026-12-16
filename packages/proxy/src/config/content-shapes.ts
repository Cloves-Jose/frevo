import { combineResults, fail, succeed, type Result } from "../shared/result.js";

export type Fields = Readonly<Record<string, unknown>>;
type Scalar = string | number;
// Como ler o valor de cada campo: os tipos do arquivo não garantem o que está escrito nele.
type ValueReader = (value: unknown) => Result<unknown, string>;
type FieldReaders = Readonly<Record<string, ValueReader>>;

export function isFields(value: unknown): value is Fields {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}

// Os campos declarados, cada um lido pelo leitor do seu nome, com o nome na frente do erro.
export function readFields(fields: Fields, readers: FieldReaders): Result<Fields, string> {
    const declared = Object.entries(fields).filter(isDeclared);
    const entries = combineResults(declared.map(([name, value]) => readField(name, value, readers)));
    return entries.ok ? succeed(Object.fromEntries(entries.value)) : entries;
}

export function readText(value: unknown): Result<string, string> {
    return isScalar(value) ? succeed(String(value)) : fail("precisa ser um texto ou um número");
}

export function readTextList(value: unknown): Result<string[], string> {
    return isScalarList(value) ? succeed(value.map(String)) : fail('precisa ser uma lista, como ["localhost:3000"]');
}

// Um valor undefined é o de uma opção condicional, como process.env.PORTA: vale como ausente.
function isDeclared([, value]: [string, unknown]): boolean {
    return value !== undefined;
}

function readField(name: string, value: unknown, readers: FieldReaders): Result<[string, unknown], string> {
    const read = Object.hasOwn(readers, name) ? readers[name] : undefined;
    if (read === undefined) {
        return fail(`Opção desconhecida: "${name}". As opções são: ${Object.keys(readers).join(", ")}`);
    }

    const content = read(value);
    return content.ok ? succeed([name, content.value]) : fail(`${name}: ${content.error}`);
}

function isScalar(value: unknown): value is Scalar {
    return typeof value === "string" || typeof value === "number";
}

function isScalarList(value: unknown): value is readonly Scalar[] {
    return Array.isArray(value) && value.every(isScalar);
}
