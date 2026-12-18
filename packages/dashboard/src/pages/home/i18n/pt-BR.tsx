import { pluralize } from "../../../shared/lib";
import type { HomeMessages } from "./home-messages";

const CONNECTION_FORMS = { one: "conexão", other: "conexões" };

export const PT_BR: HomeMessages = {
    title: "Visão geral",
    subtitle: "O último minuto do tráfego que passou pelo frevo, atualizado a cada segundo.",
    metrics: {
        "request-rate": {
            label: "Requisições por segundo",
            explanation: "A média de requisições que terminaram a cada segundo no último minuto.",
        },
        "first-byte-latency": {
            label: "Tempo até o primeiro byte",
            explanation:
                "Do fim da leitura da requisição ao primeiro byte da resposta, no último minuto. Metade das trocas foi mais rápida que o p50, e só 5% foram mais lentas que o p95.",
        },
        errors: {
            label: "Erros 4xx e 5xx, por quem gerou",
            explanation:
                "Respostas 4xx e 5xx do último minuto, separadas por quem as gerou: o backend, as rotas da aplicação, o proxy ou a conexão.",
        },
        "open-now": {
            label: "Abertos agora",
            explanation:
                "Conexões de clientes com o frevo neste momento, sem contar as do painel, e quantas respostas em stream e túneis de WebSocket estão em andamento.",
        },
    },
    whatIs: (metric) => `O que é ${metric}`,
    errorOrigins: { backend: "Backend", proxy: "Proxy", application: "Aplicação", connection: "Conexão" },
    connections: (count) => pluralize(count, CONNECTION_FORMS),
    streams: "Streams",
    tunnels: "Túneis",
    backends: {
        title: "Backends",
        states: { up: "Ativo", down: "Inativo" },
        since: (time) => `Desde ${time}`,
        routes: (prefixes) => `Rotas: ${prefixes}`,
        noBackends: (targetOption) => (
            <>
                Sem backends: o frevo está atendendo pelas rotas da aplicação. Para usá-lo como proxy, rode com {targetOption}.
            </>
        ),
    },
    lastError: {
        title: "Último erro",
        noFailure: "Nenhuma falha desde que o frevo começou.",
        learnMore: "Entenda este erro",
    },
    recent: {
        title: "Últimas trocas",
        caption: "Últimas trocas, da mais recente para a mais antiga",
        noExchanges: "Nenhuma troca ainda: as requisições aparecem aqui assim que passam pelo frevo.",
        time: "Hora",
        request: "Requisição",
        status: "Status",
        kind: "Tipo",
        backend: "Backend",
        duration: "Duração",
        bytes: "Bytes",
    },
};
