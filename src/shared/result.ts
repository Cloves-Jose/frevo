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
