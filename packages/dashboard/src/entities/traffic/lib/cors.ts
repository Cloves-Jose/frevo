import { EXCHANGE_KIND, RESPONSE_ORIGIN, type ExchangeEvent, type HeaderList, type RecordedRequest, type RecordedResponse } from "@frevo/events";

import { STATUS_CLASS, statusClassOf } from "../../../shared/lib";

// Por que o navegador não entrega a resposta ao JavaScript de uma página de outra origem.
export const CORS_PROBLEM = {
    // O frevo gerou a resposta (um 502, um 429): o erro de CORS do navegador esconde o verdadeiro.
    HIDDEN_PROXY_ERROR: "hidden-proxy-error",
    PREFLIGHT_REFUSED: "preflight-refused",
    MISSING_ALLOW_ORIGIN: "missing-allow-origin",
    OTHER_ORIGIN_ALLOWED: "other-origin-allowed",
    WILDCARD_WITH_CREDENTIALS: "wildcard-with-credentials",
    MISSING_ALLOW_CREDENTIALS: "missing-allow-credentials",
    METHOD_NOT_ALLOWED: "method-not-allowed",
    HEADER_NOT_ALLOWED: "header-not-allowed",
} as const;

export type CorsProblem = (typeof CORS_PROBLEM)[keyof typeof CORS_PROBLEM];

export interface CorsBlock {
    problem: CorsProblem;
    // A origem da página que fez a chamada.
    origin: string;
    // O que foi recusado: a origem liberada no lugar desta, o método ou os cabeçalhos.
    detail?: string | undefined;
}

type Finding = Omit<CorsBlock, "origin">;

// A requisição e a resposta como o navegador as compara.
interface CorsCheck {
    origin: string;
    request: ReadonlyMap<string, string>;
    response: ReadonlyMap<string, string>;
    status: number;
}

const ANY = "*";
const CREDENTIALS_ALLOWED = "true";
const CORS_FETCH_MODE = "cors";
const PREFLIGHT_METHOD = "OPTIONS";
const NOT_MODIFIED = 304;
const AUTHORIZATION = "authorization";
// Fetch §2.2.1: o preflight nunca precisa liberar estes.
const ALWAYS_ALLOWED_METHODS: ReadonlySet<string> = new Set(["GET", "HEAD", "POST"]);

// As regras do padrão Fetch (§3.2 e §4.9), que só o navegador aplica: o frevo e o backend veem uma troca normal.
export function corsBlockOf({ kind, request, response }: ExchangeEvent): CorsBlock | undefined {
    if (request === undefined || kind === EXCHANGE_KIND.WEBSOCKET || response.status === NOT_MODIFIED) return undefined;
    const check = describeCheck(request, response);
    if (check === undefined) return undefined;
    const finding = isPreflight(request, check) ? findPreflightProblem(check) : findOriginProblem(check);
    if (finding === undefined) return undefined;
    return { ...(isGeneratedByFrevo(response) ? { problem: CORS_PROBLEM.HIDDEN_PROXY_ERROR } : finding), origin: check.origin };
}

function describeCheck(request: RecordedRequest, response: RecordedResponse): CorsCheck | undefined {
    const headers = readHeaders(request.headers);
    const origin = headers.get("origin");
    if (origin === undefined || !isCrossOriginFetch(origin, headers)) return undefined;
    return { origin, request: headers, response: readHeaders(response.headers), status: response.status };
}

// O navegador também envia o Origin no POST da própria página e no envio de um formulário, em que o CORS não vale. O
// Sec-Fetch-Mode diz qual é o caso; sem ele (um navegador antigo, um curl), a origem decide.
function isCrossOriginFetch(origin: string, headers: ReadonlyMap<string, string>): boolean {
    const mode = headers.get("sec-fetch-mode") ?? CORS_FETCH_MODE;
    return mode === CORS_FETCH_MODE && origin !== `http://${headers.get("host")}` && headers.get("sec-fetch-site") !== "same-origin";
}

function isPreflight({ method }: RecordedRequest, { request }: CorsCheck): boolean {
    return method === PREFLIGHT_METHOD && request.has("access-control-request-method");
}

function isGeneratedByFrevo({ origin }: RecordedResponse): boolean {
    return origin === RESPONSE_ORIGIN.PROXY;
}

function findPreflightProblem(check: CorsCheck): Finding | undefined {
    if (statusClassOf(check.status) !== STATUS_CLASS.SUCCESS) return { problem: CORS_PROBLEM.PREFLIGHT_REFUSED, detail: String(check.status) };
    return findOriginProblem(check) ?? findMethodProblem(check) ?? findHeaderProblem(check);
}

function findOriginProblem(check: CorsCheck): Finding | undefined {
    const allowed = check.response.get("access-control-allow-origin");
    if (allowed === undefined) return { problem: CORS_PROBLEM.MISSING_ALLOW_ORIGIN };
    if (allowed !== ANY && allowed !== check.origin) return { problem: CORS_PROBLEM.OTHER_ORIGIN_ALLOWED, detail: allowed };
    return sendsCredentials(check) ? findCredentialsProblem(check, allowed) : undefined;
}

// Numa chamada a outra origem, o navegador só envia cookies com credentials: "include". O preflight nunca os leva.
function sendsCredentials({ request }: CorsCheck): boolean {
    return request.has("cookie");
}

function findCredentialsProblem({ response }: CorsCheck, allowedOrigin: string): Finding | undefined {
    if (allowedOrigin === ANY) return { problem: CORS_PROBLEM.WILDCARD_WITH_CREDENTIALS };
    if (response.get("access-control-allow-credentials") === CREDENTIALS_ALLOWED) return undefined;
    return { problem: CORS_PROBLEM.MISSING_ALLOW_CREDENTIALS };
}

function findMethodProblem({ request, response }: CorsCheck): Finding | undefined {
    const method = request.get("access-control-request-method") ?? "";
    const allowed = listValues(response.get("access-control-allow-methods"));
    if (ALWAYS_ALLOWED_METHODS.has(method) || allowed.includes(method) || allowed.includes(ANY)) return undefined;
    return { problem: CORS_PROBLEM.METHOD_NOT_ALLOWED, detail: method };
}

function findHeaderProblem({ request, response }: CorsCheck): Finding | undefined {
    const allowed = listValues(response.get("access-control-allow-headers")?.toLowerCase());
    const requested = listValues(request.get("access-control-request-headers")?.toLowerCase());
    const refused = requested.filter((name) => !isHeaderAllowed(name, allowed));
    return refused.length === 0 ? undefined : { problem: CORS_PROBLEM.HEADER_NOT_ALLOWED, detail: refused.join(", ") };
}

// O curinga não cobre o Authorization, que precisa ser liberado pelo nome.
function isHeaderAllowed(name: string, allowed: readonly string[]): boolean {
    return allowed.includes(name) || (name !== AUTHORIZATION && allowed.includes(ANY));
}

// Com o mesmo campo repetido, o navegador lê os valores juntos: dois Access-Control-Allow-Origin não liberam nenhum.
function readHeaders(headers: HeaderList): ReadonlyMap<string, string> {
    const combined = new Map<string, string>();
    for (const [name, value] of headers) {
        const key = name.toLowerCase();
        combined.set(key, combined.has(key) ? `${combined.get(key)}, ${value}` : value);
    }
    return combined;
}

function listValues(value = ""): string[] {
    return value.split(",").map((item) => item.trim()).filter((item) => item !== "");
}
