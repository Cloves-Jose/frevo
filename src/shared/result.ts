export interface Success<Value> {
    ok: true;
    value: Value;
}

export interface Failure {
    ok: false;
    error: string;
}

export type Result<Value> = Success<Value> | Failure;

export function succeed<Value>(value: Value): Success<Value> {
    return { ok: true, value };
}

export function fail(error: string): Failure {
    return { ok: false, error };
}

