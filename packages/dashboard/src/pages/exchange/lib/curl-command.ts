import type { HeaderPair, RecordedRequest } from "@frevo/events";

// O frevo ouve na 8080, fixa até o frevo.config.ts. Só um cliente HTTP/1.0 chega sem o Host.
const DEFAULT_HOST = "localhost:8080";
const HOST_HEADER = "host";
const METHOD = { GET: "GET", HEAD: "HEAD" } as const;
// O curl escreve estes sozinho, a partir da URL e da própria conexão. Com o Content-Length original e sem o corpo, o
// servidor esperaria por bytes que nunca chegariam.
const CURL_OWN_HEADERS: ReadonlySet<string> = new Set([
    HOST_HEADER,
    "connection",
    "content-length",
    "expect",
    "keep-alive",
    "proxy-connection",
    "te",
    "transfer-encoding",
    "upgrade",
]);
const LINE_CONTINUATION = " \\\n  ";

// Quais valores não vão no comando, e o que entra no lugar deles.
export interface HeaderMask {
    isHidden(name: string): boolean;
    placeholder: string;
}

// A requisição como o cliente a fez, num comando para o terminal. Um valor mascarado na tela também vai mascarado.
export function buildCurlCommand(request: RecordedRequest, mask: HeaderMask): string {
    const headers = request.headers.filter(([name]) => !CURL_OWN_HEADERS.has(name));
    const headerOptions = headers.map((header) => `-H ${quoteForShell(serializeHeader(header, mask))}`);
    // Sem o --globoff, o curl leria os colchetes e as chaves de uma query (?ids[]=1) como um padrão a expandir.
    return ["curl --globoff", ...methodOptionsFor(request.method), ...headerOptions, quoteForShell(urlOf(request))].join(LINE_CONTINUATION);
}

// Com "-X HEAD", o curl esperaria pelo corpo que a resposta a HEAD anuncia e não traz.
function methodOptionsFor(method: string): string[] {
    if (method === METHOD.GET) return [];
    return method === METHOD.HEAD ? ["--head"] : [`-X ${quoteForShell(method)}`];
}

function serializeHeader([name, value]: HeaderPair, { isHidden, placeholder }: HeaderMask): string {
    if (isHidden(name)) return `${name}: ${placeholder}`;
    // Para o curl, "nome:" tira o cabeçalho, e "nome;" o envia vazio.
    return value === "" ? `${name};` : `${name}: ${value}`;
}

function urlOf({ headers, target }: RecordedRequest): string {
    const host = new Map(headers).get(HOST_HEADER) ?? DEFAULT_HOST;
    return `http://${host}${target}`;
}

// Os valores vieram de quem fez a requisição, e o comando vai para um terminal. Entre aspas simples, o shell não
// interpreta nada; a única saída delas é outra aspa simples, que fecha, entra escapada e abre de novo.
function quoteForShell(text: string): string {
    return `'${text.replaceAll("'", String.raw`'\''`)}'`;
}
