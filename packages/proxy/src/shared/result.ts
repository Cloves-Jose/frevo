export interface Success<Value> {
    ok: true;
    value: Value;
}

export interface Failure<Cause> {
    ok: false;
    error: Cause;
}

export type Result<Value, Cause> = Success<Value> | Failure<Cause>;

export function succeed<Value>(value: Value): Success<Value> {
    return { ok: true, value };
}

export function fail<Cause>(error: Cause): Failure<Cause> {
    return { ok: false, error };
}

// Junta uma lista de resultados em um só: a primeira falha, ou todos os valores quando nenhum falhou.
export function combineResults<Value, Cause>(results: readonly Result<Value, Cause>[]): Result<Value[], Cause> {
    const firstFailure = results.find(isFailure);
    if (firstFailure !== undefined) {
        return firstFailure;
    }

    return succeed(results.flatMap((result) => (result.ok ? [result.value] : [])));
}

// O valor de cada resultado, na mesma chave; e a causa comum às falhas.
type ValuesOf<Results> = { [Name in keyof Results]: Results[Name] extends Result<infer Value, unknown> ? Value : never };
type CauseOf<Results> = Results[keyof Results] extends Result<unknown, infer Cause> ? Cause : never;

// O mesmo, para resultados com nome: a primeira falha, na ordem das chaves, ou um objeto com os valores nas mesmas chaves.
export function combineNamedResults<Results extends Record<string, Result<unknown, unknown>>>(
    results: Results,
): Result<ValuesOf<Results>, CauseOf<Results>> {
    const entries = Object.entries(results);
    const firstFailure = entries.map(([, result]) => result).find(isFailure);
    if (firstFailure !== undefined) {
        return firstFailure as Failure<CauseOf<Results>>;
    }

    // O Object.fromEntries não sabe que cada chave volta com o valor do seu resultado; a montagem acima garante isso.
    return succeed(Object.fromEntries(entries.flatMap(([name, result]) => (result.ok ? [[name, result.value]] : []))) as ValuesOf<Results>);
}
function isFailure<Value, Cause>(result: Result<Value, Cause>): result is Failure<Cause> {
    return !result.ok;
}
