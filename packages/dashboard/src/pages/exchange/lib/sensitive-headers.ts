// Os campos que carregam credenciais: mascarados até a pessoa pedir para ver.
const SENSITIVE_HEADERS: ReadonlySet<string> = new Set(["authorization", "proxy-authorization", "cookie", "set-cookie"]);
const MASK = "••••••••";
// RFC 9110 §11.4: "Bearer <token>". O esquema não é segredo, e diz que tipo de credencial foi enviada; sem a credencial
// depois dele, o valor inteiro pode ser o segredo.
const CREDENTIALS_WITH_SCHEME = /^(Basic|Bearer|Digest) +\S/i;

export function isSensitiveHeader(name: string): boolean {
    return SENSITIVE_HEADERS.has(name.toLowerCase());
}

export function maskValue(value: string): string {
    const scheme = CREDENTIALS_WITH_SCHEME.exec(value)?.[1];
    return scheme === undefined ? MASK : `${scheme} ${MASK}`;
}
