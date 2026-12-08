import { parseCommandLine, type CommandLine } from "./cli.js";
import type { RequestHandler } from "./http/handler.js";
import { serializeAuthority } from "./proxy/backend-address.js";
import { createProxyHandler, DEFAULT_BACKEND_TIMEOUT_MS } from "./proxy/proxy-handler.js";
import { route } from "./router.js";
import { createHttpServer } from "./server.js";

const PORT = 8080;
const FAILURE_EXIT_CODE = 1;
const FIRST_USER_ARGUMENT = 2;

const commandLine = parseCommandLine(process.argv.slice(FIRST_USER_ARGUMENT));
if (!commandLine.ok) {
    exitWithError(commandLine.error);
}

const server = createHttpServer(chooseRequestHandler(commandLine.value));
server.listen(PORT, () => console.log(`Ouvindo na porta ${PORT}`));

// Com um backend, o frevo é um reverse proxy para ele; sem, atende as rotas da própria aplicação.
function chooseRequestHandler({ proxy }: CommandLine): RequestHandler {
    if (proxy === undefined) {
        return route;
    }

    console.log(`Encaminhando para http://${serializeAuthority(proxy.backend)}`);
    return createProxyHandler({ ...proxy, timeoutMs: DEFAULT_BACKEND_TIMEOUT_MS });
}

function exitWithError(message: string): never {
    console.error(message);
    process.exit(FAILURE_EXIT_CODE);
}
