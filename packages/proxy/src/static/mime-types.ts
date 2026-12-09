import path from "node:path";

// Sem tipo conhecido, o navegador baixa o arquivo em vez de tentar interpretá-lo, o que é o comportamento seguro.
const DEFAULT_CONTENT_TYPE = "application/octet-stream";

const CONTENT_TYPES: ReadonlyMap<string, string> = new Map([
    [".html", "text/html; charset=utf-8"],
    [".css", "text/css; charset=utf-8"],
    [".js", "text/javascript; charset=utf-8"],
    [".mjs", "text/javascript; charset=utf-8"],
    [".json", "application/json"],
    [".txt", "text/plain; charset=utf-8"],
    [".svg", "image/svg+xml"],
    [".png", "image/png"],
    [".jpg", "image/jpeg"],
    [".jpeg", "image/jpeg"],
    [".gif", "image/gif"],
    [".webp", "image/webp"],
    [".ico", "image/x-icon"],
    [".woff2", "font/woff2"],
    [".pdf", "application/pdf"],
    [".wasm", "application/wasm"],
    [".mp4", "video/mp4"],
]);

export function findContentType(filePath: string): string {
    return CONTENT_TYPES.get(path.extname(filePath).toLowerCase()) ?? DEFAULT_CONTENT_TYPE;
}
