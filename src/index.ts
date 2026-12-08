import { parseArgs } from "node:util";
import type { RequestHandler } from "./http/handler.js";
import { parseBackendAddress, serializeAuthority } from "./proxy/backend-address.js";
import { createProxyHandler, DEFAULT_BACKEND_TIMEOUT_MS } from "./proxy/proxy-handler.js";
import { route } from "./router.js";
import { createHttpServer } from "./server.js";

const PORT = 8080;
const FAILURE_EXIT_CODE = 1;

const { values } = parseArgs({ options: { target: { type: "string" } } });
const server = createHttpServer(chooseRequestHandler(values.target));
server.listen(PORT, () => console.log(`Ouvindo na porta ${PORT}`));

// Com --target, o frevo é um reverse proxy para esse backend; sem ele, atende as rotas da própria aplicação.
function chooseRequestHandler(target: string | undefined): RequestHandler {
    if (target === undefined) {
        return route;
    }

    const backend = parseBackendAddress(target);
    if (!backend.ok) {
        exitWithError(backend.error);
    }

    console.log(`Encaminhando para http://${serializeAuthority(backend.value)}`);
    return createProxyHandler({ backend: backend.value, timeoutMs: DEFAULT_BACKEND_TIMEOUT_MS });
}

function exitWithError(message: string): never {
    console.error(message);
    process.exit(FAILURE_EXIT_CODE);
}
