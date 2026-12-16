import { readFileSync } from "node:fs";
import { CONFIG_FLAG, OPTION_FLAGS, PROFILE_FLAG } from "./config/option-flags.js";

const HELP_FLAG = "help";
const VERSION_FLAG = "version";
// Na mesma distância do src/ e do dist/.
const PACKAGE_FILE = new URL("../package.json", import.meta.url);
const COLUMN_GAP = 2;

type ProxyFlag = (typeof OPTION_FLAGS)[keyof typeof OPTION_FLAGS];
type Flag = ProxyFlag | typeof CONFIG_FLAG | typeof PROFILE_FLAG | typeof HELP_FLAG | typeof VERSION_FLAG;

interface FlagHelp {
    // Vazio quando a opção não leva valor.
    value: string;
    description: string;
}

// Uma explicação por opção, garantida pelo tipo: uma opção nova não compila sem a sua.
const FLAG_HELP: Readonly<Record<Flag, FlagHelp>> = {
    target: { value: "<endereço>", description: "O backend que recebe as requisições; repita para distribuir entre vários" },
    "strip-prefix": { value: "<prefixo>", description: "Remove o prefixo do caminho antes de encaminhar (/api/users → /users)" },
    balance: { value: "<estratégia>", description: "round-robin (padrão) ou least-connections" },
    "rate-limit": { value: "<limite>", description: "Requisições por cliente, como 10/s ou 600/m (padrão: sem limite)" },
    timeout: { value: "<duração>", description: "Quanto esperar a resposta do backend (padrão: 30s)" },
    chaos: { value: "<problemas>", description: "unstable-backend, ou latency=200ms,jitter=50ms,error=10%,drop=5%,cut=5%" },
    port: { value: "<porta>", description: "A porta do frevo (padrão: 8080)" },
    "dashboard-port": { value: "<porta>", description: "A porta do painel (padrão: 8081)" },
    "dashboard-host": { value: "<IP>", description: "De onde o painel aceita conexões (padrão: 127.0.0.1); num contêiner, 0.0.0.0" },
    config: { value: "<arquivo>", description: "O arquivo de configuração (padrão: frevo.config.ts na pasta atual)" },
    profile: { value: "<perfil>", description: "O perfil do arquivo de configuração" },
    "log-format": { value: "<formato>", description: "text (padrão) ou json" },
    "log-level": { value: "<nível>", description: "debug, info (padrão), warn ou error" },
    help: { value: "", description: "Mostra esta ajuda (também -h)" },
    version: { value: "", description: "Mostra a versão (também -v)" },
};

const INTRODUCTION = `frevo: reverse proxy para desenvolvimento local, com um painel do tráfego em tempo real

Uso: frevo --target <endereço do backend> [opções]

Exemplos:
  frevo --target localhost:3000
  frevo --target localhost:3000 --target localhost:3001 --balance least-connections
  frevo --target localhost:3000 --chaos unstable-backend

Opções:`;

const ANSWERS: ReadonlyMap<string, () => string> = new Map([
    ["--help", describeHelp],
    ["-h", describeHelp],
    ["--version", readVersion],
    ["-v", readVersion],
]);

// O texto pedido com --help ou --version, que valem sobre o resto da linha, mesmo com um erro nela; ausente quando ela
// pede para iniciar o frevo.
export function answerInformationRequest(args: readonly string[]): string | undefined {
    const request = args.find((argument) => ANSWERS.has(argument));
    return request === undefined ? undefined : ANSWERS.get(request)?.();
}

function describeHelp(): string {
    const rows = Object.entries(FLAG_HELP).map(([flag, { value, description }]) => ({ usage: `--${flag} ${value}`, description }));
    const width = Math.max(...rows.map(({ usage }) => usage.length)) + COLUMN_GAP;
    return [INTRODUCTION, ...rows.map(({ usage, description }) => `  ${usage.padEnd(width)}${description}`)].join("\n");
}

function readVersion(): string {
    const { version } = JSON.parse(readFileSync(PACKAGE_FILE, "utf8")) as { version: string };
    return version;
}
