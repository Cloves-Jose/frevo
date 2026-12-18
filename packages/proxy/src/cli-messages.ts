import type { CONFIG_FLAG, OPTION_FLAGS, PROFILE_FLAG } from "./config/option-flags.js";
import type { LocalizedText } from "./shared/localized-text.js";

export const HELP_FLAG = "help";
export const VERSION_FLAG = "version";

type ProxyFlag = (typeof OPTION_FLAGS)[keyof typeof OPTION_FLAGS];
type Flag = ProxyFlag | typeof CONFIG_FLAG | typeof PROFILE_FLAG | typeof HELP_FLAG | typeof VERSION_FLAG;

interface FlagHelp {
    // O que a opção espera; ausente quando ela não leva valor.
    value?: LocalizedText;
    description: LocalizedText;
}

const PORT_VALUE: LocalizedText = { "pt-BR": "<porta>", en: "<port>", es: "<puerto>" };

// Curta, para caber no fim de uma mensagem de erro; o --help explica cada opção.
export const USAGE: LocalizedText = {
    "pt-BR":
        "Uso: frevo [--target <endereço do backend>... [--strip-prefix <prefixo>] [--balance round-robin|least-connections] " +
        "[--rate-limit <requisições>/s|m] [--timeout <duração>] [--chaos unstable-backend|<parâmetros>]] " +
        "[--port <porta>] [--dashboard-port <porta>] [--dashboard-host <IP>] [--config <arquivo>] [--profile <perfil>] " +
        "[--log-format text|json] [--log-level debug|info|warn|error] [--lang pt-BR|en|es], " +
        "por exemplo: frevo --target localhost:3000 --target localhost:3001 --strip-prefix /api. Todas as opções, explicadas: frevo --help",
    en:
        "Usage: frevo [--target <backend address>... [--strip-prefix <prefix>] [--balance round-robin|least-connections] " +
        "[--rate-limit <requests>/s|m] [--timeout <duration>] [--chaos unstable-backend|<parameters>]] " +
        "[--port <port>] [--dashboard-port <port>] [--dashboard-host <IP>] [--config <file>] [--profile <profile>] " +
        "[--log-format text|json] [--log-level debug|info|warn|error] [--lang pt-BR|en|es], " +
        "for example: frevo --target localhost:3000 --target localhost:3001 --strip-prefix /api. All the options, explained: frevo --help",
    es:
        "Uso: frevo [--target <dirección del backend>... [--strip-prefix <prefijo>] [--balance round-robin|least-connections] " +
        "[--rate-limit <peticiones>/s|m] [--timeout <duración>] [--chaos unstable-backend|<parámetros>]] " +
        "[--port <puerto>] [--dashboard-port <puerto>] [--dashboard-host <IP>] [--config <archivo>] [--profile <perfil>] " +
        "[--log-format text|json] [--log-level debug|info|warn|error] [--lang pt-BR|en|es], " +
        "por ejemplo: frevo --target localhost:3000 --target localhost:3001 --strip-prefix /api. Todas las opciones, explicadas: frevo --help",
};

const EXAMPLES = `  frevo --target localhost:3000
  frevo --target localhost:3000 --target localhost:3001 --balance least-connections
  frevo --target localhost:3000 --chaos unstable-backend`;

export const HELP_INTRODUCTION: LocalizedText = {
    "pt-BR": `frevo: reverse proxy para desenvolvimento local, com um painel do tráfego em tempo real

Uso: frevo --target <endereço do backend> [opções]

Exemplos:
${EXAMPLES}

Opções:`,
    en: `frevo: a reverse proxy for local development, with a real-time traffic dashboard

Usage: frevo --target <backend address> [options]

Examples:
${EXAMPLES}

Options:`,
    es: `frevo: un reverse proxy para desarrollo local, con un panel del tráfico en tiempo real

Uso: frevo --target <dirección del backend> [opciones]

Ejemplos:
${EXAMPLES}

Opciones:`,
};

// Uma explicação por opção, garantida pelo tipo: uma opção nova não compila sem a sua, em todos os idiomas.
export const FLAG_HELP: Readonly<Record<Flag, FlagHelp>> = {
    target: {
        value: { "pt-BR": "<endereço>", en: "<address>", es: "<dirección>" },
        description: {
            "pt-BR": "O backend que recebe as requisições; repita para distribuir entre vários",
            en: "The backend that receives the requests; repeat it to spread them across several",
            es: "El backend que recibe las peticiones; repítelo para repartirlas entre varios",
        },
    },
    "strip-prefix": {
        value: { "pt-BR": "<prefixo>", en: "<prefix>", es: "<prefijo>" },
        description: {
            "pt-BR": "Remove o prefixo do caminho antes de encaminhar (/api/users → /users)",
            en: "Removes the prefix from the path before forwarding (/api/users → /users)",
            es: "Quita el prefijo de la ruta antes de reenviar (/api/users → /users)",
        },
    },
    balance: {
        value: { "pt-BR": "<estratégia>", en: "<strategy>", es: "<estrategia>" },
        description: {
            "pt-BR": "round-robin (padrão) ou least-connections",
            en: "round-robin (default) or least-connections",
            es: "round-robin (por defecto) o least-connections",
        },
    },
    "rate-limit": {
        value: { "pt-BR": "<limite>", en: "<limit>", es: "<límite>" },
        description: {
            "pt-BR": "Requisições por cliente, como 10/s ou 600/m (padrão: sem limite)",
            en: "Requests per client, such as 10/s or 600/m (default: no limit)",
            es: "Peticiones por cliente, como 10/s o 600/m (por defecto: sin límite)",
        },
    },
    timeout: {
        value: { "pt-BR": "<duração>", en: "<duration>", es: "<duración>" },
        description: {
            "pt-BR": "Quanto esperar a resposta do backend (padrão: 30s)",
            en: "How long to wait for the backend's response (default: 30s)",
            es: "Cuánto esperar la respuesta del backend (por defecto: 30s)",
        },
    },
    chaos: {
        value: { "pt-BR": "<problemas>", en: "<problems>", es: "<problemas>" },
        description: {
            "pt-BR": "unstable-backend, ou latency=200ms,jitter=50ms,error=10%,drop=5%,cut=5%",
            en: "unstable-backend, or latency=200ms,jitter=50ms,error=10%,drop=5%,cut=5%",
            es: "unstable-backend, o latency=200ms,jitter=50ms,error=10%,drop=5%,cut=5%",
        },
    },
    port: {
        value: PORT_VALUE,
        description: {
            "pt-BR": "A porta do frevo (padrão: 8080)",
            en: "The port of frevo (default: 8080)",
            es: "El puerto de frevo (por defecto: 8080)",
        },
    },
    "dashboard-port": {
        value: PORT_VALUE,
        description: {
            "pt-BR": "A porta do painel (padrão: 8081)",
            en: "The port of the dashboard (default: 8081)",
            es: "El puerto del panel (por defecto: 8081)",
        },
    },
    "dashboard-host": {
        value: { "pt-BR": "<IP>", en: "<IP>", es: "<IP>" },
        description: {
            "pt-BR": "De onde o painel aceita conexões (padrão: 127.0.0.1); num contêiner, 0.0.0.0",
            en: "Where the dashboard accepts connections from (default: 127.0.0.1); in a container, 0.0.0.0",
            es: "Desde dónde acepta conexiones el panel (por defecto: 127.0.0.1); en un contenedor, 0.0.0.0",
        },
    },
    config: {
        value: { "pt-BR": "<arquivo>", en: "<file>", es: "<archivo>" },
        description: {
            "pt-BR": "O arquivo de configuração (padrão: frevo.config.ts na pasta atual)",
            en: "The configuration file (default: frevo.config.ts in the current folder)",
            es: "El archivo de configuración (por defecto: frevo.config.ts en la carpeta actual)",
        },
    },
    profile: {
        value: { "pt-BR": "<perfil>", en: "<profile>", es: "<perfil>" },
        description: {
            "pt-BR": "O perfil do arquivo de configuração",
            en: "The profile of the configuration file",
            es: "El perfil del archivo de configuración",
        },
    },
    "log-format": {
        value: { "pt-BR": "<formato>", en: "<format>", es: "<formato>" },
        description: {
            "pt-BR": "text (padrão) ou json",
            en: "text (default) or json",
            es: "text (por defecto) o json",
        },
    },
    "log-level": {
        value: { "pt-BR": "<nível>", en: "<level>", es: "<nivel>" },
        description: {
            "pt-BR": "debug, info (padrão), warn ou error",
            en: "debug, info (default), warn or error",
            es: "debug, info (por defecto), warn o error",
        },
    },
    lang: {
        value: { "pt-BR": "<idioma>", en: "<language>", es: "<idioma>" },
        description: {
            "pt-BR": "pt-BR, en ou es, no log e nas respostas de erro (padrão: o idioma do sistema)",
            en: "pt-BR, en or es, in the log and in error responses (default: the system language)",
            es: "pt-BR, en o es, en el log y en las respuestas de error (por defecto: el idioma del sistema)",
        },
    },
    help: {
        description: {
            "pt-BR": "Mostra esta ajuda (também -h)",
            en: "Shows this help (also -h)",
            es: "Muestra esta ayuda (también -h)",
        },
    },
    version: {
        description: {
            "pt-BR": "Mostra a versão (também -v)",
            en: "Shows the version (also -v)",
            es: "Muestra la versión (también -v)",
        },
    },
};
