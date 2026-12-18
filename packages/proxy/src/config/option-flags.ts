import type { OptionName } from "./options.js";

// As opções que também existem na linha de comando. As outras, raras, ficam só no frevo.config.ts, para a mensagem de
// uso continuar curta.
export const OPTION_FLAGS = {
    targets: "target",
    stripPrefix: "strip-prefix",
    balance: "balance",
    rateLimit: "rate-limit",
    timeout: "timeout",
    chaos: "chaos",
    port: "port",
    dashboardPort: "dashboard-port",
    dashboardHost: "dashboard-host",
    logFormat: "log-format",
    logLevel: "log-level",
    lang: "lang",
} as const satisfies Partial<Record<OptionName, string>>;

// As que só a linha de comando tem: dizem onde ler as outras.
export const CONFIG_FLAG = "config";
export const PROFILE_FLAG = "profile";

const FLAGS: Readonly<Partial<Record<OptionName, string>>> = OPTION_FLAGS;

// "--rate-limit", ou o nome do arquivo quando a opção só existe nele.
export function nameForPeople(name: OptionName): string {
    const flag = FLAGS[name];
    return flag === undefined ? name : `--${flag}`;
}
