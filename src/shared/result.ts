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

function isFailure<Value, Cause>(result: Result<Value, Cause>): result is Failure<Cause> {
    return !result.ok;
}
