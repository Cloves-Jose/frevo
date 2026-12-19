import type { Locale } from "@frevo/events";
import type { BalancingStrategy } from "../proxy/load-balancer.js";
import type { LogLevel } from "../shared/log-entry.js";
import type { LogFormatName } from "../shared/log-formats.js";

// O formato do frevo.config.ts, importado de "frevo-proxy" por quem o escreve. Este módulo é a entrada pública do pacote e só
// tem tipos: importá-lo não inicia o servidor. Os valores são os mesmos textos da linha de comando.
export interface FrevoOptions {
    /** Os backends, como "localhost:3000". Com mais de um, o frevo distribui as requisições. */
    targets?: readonly string[];
    /**
     * Um grupo de backends por começo de caminho, no lugar de targets, como { "/api": { targets: ["localhost:3000"] } }.
     * Vence o prefixo mais longo, em qualquer ordem, e "/" recebe o resto.
     */
    routes?: Readonly<Record<string, FrevoRoute>>;
    /** O prefixo removido do caminho antes de encaminhar, como "/api". */
    stripPrefix?: string;
    /** Como distribuir entre os backends. Padrão: "round-robin". */
    balance?: BalancingStrategy;
    /** O limite de requisições por cliente, como "10/s" ou "600/m". Padrão: sem limite. */
    rateLimit?: string;
    /** Quanto esperar a resposta do backend, como "30s" ou "5m". Padrão: "30s". */
    timeout?: string;
    /** Quanto esperar a conexão com o backend abrir. Padrão: "5s". */
    connectTimeout?: string;
    /**
     * Se uma conexão com o backend serve a várias requisições. Padrão: true. Com false, cada requisição abre a sua, para um
     * backend que se dê mal com conexões abertas, como um que atende uma por vez.
     */
    reuseConnections?: boolean;
    /** O maior corpo de requisição aceito, como "512kb" ou "10mb". Padrão: "1mb". */
    maxBody?: string;
    /** Problemas provocados de propósito: "unstable-backend" ou "latency=200ms,error=10%". */
    chaos?: string;
    /** A porta do frevo. Padrão: 8080. */
    port?: number;
    /** A porta do painel. Padrão: 8081. */
    dashboardPort?: number;
    /**
     * O endereço em que o painel escuta. Padrão: "127.0.0.1", só a própria máquina, porque ele mostra cabeçalhos com
     * credenciais. Num contêiner, "0.0.0.0", com a porta publicada só em 127.0.0.1.
     */
    dashboardHost?: string;
    /** Padrão: "text". */
    logFormat?: LogFormatName;
    /** Padrão: "info". */
    logLevel?: LogLevel;
    /** O idioma do log e das respostas de erro. Padrão: o do sistema. O painel usa o do navegador. */
    lang?: Locale;
}

export interface FrevoRoute {
    /** Os backends que atendem o prefixo, como "localhost:3000". */
    targets: readonly string[];
    /** Como distribuir entre eles. Padrão: o balance geral. */
    balance?: BalancingStrategy;
    /**
     * O que o backend recebe no lugar do prefixo: em "/api", "/v1" leva /api/users a /v1/users, e "/" só remove o /api.
     * O Location e o Path dos cookies são desfeitos na resposta. Vale sobre o stripPrefix geral.
     */
    rewriteTo?: string;
}

export interface FrevoConfig extends FrevoOptions {
    /** Conjuntos de opções com nome, escolhidos com --profile: cada um muda só o que declara. */
    profiles?: Readonly<Record<string, FrevoOptions>>;
}
