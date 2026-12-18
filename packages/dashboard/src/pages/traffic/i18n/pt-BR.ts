import { pluralize } from "../../../shared/lib";
import type { TrafficPageMessages } from "./traffic-page-messages";

const EXCHANGE_FORMS = { one: "troca", other: "trocas" };
const NEW_EXCHANGE_FORMS = { one: "troca nova chegou", other: "trocas novas chegaram" };

export const PT_BR: TrafficPageMessages = {
    title: "Tráfego ao vivo",
    subtitle: "Cada requisição que passa pelo frevo, na ordem em que chegou, com as novas embaixo.",
    actions: { export: "Exportar", clear: "Limpar", pause: "Pausar stream", resume: "Retomar stream" },
    notices: {
        reconnecting: "Reconectando ao frevo. A lista fica parada até a conexão voltar.",
        paused: (arrived) => `Lista pausada: ${arrived} ${pluralize(arrived, NEW_EXCHANGE_FORMS)} desde a pausa.`,
    },
    filters: {
        barLabel: "Filtros do tráfego",
        searchLabel: "Buscar no caminho",
        searchPlaceholder: "Buscar no caminho...",
        choices: {
            status: { label: "Status", all: "Todos os status" },
            origin: { label: "Origem", all: "Todas as origens" },
            method: { label: "Método", all: "Todos os métodos" },
            backend: { label: "Backend", all: "Todos os backends" },
        },
        failed: "Com falha",
        yourCode: "Seu código",
        proxy: "Proxy",
        connection: "Conexão",
        clear: "Limpar filtros",
        count: (shown, total) => `${shown} de ${total} ${pluralize(total, EXCHANGE_FORMS)}`,
    },
    list: {
        label: "Lista de trocas",
        caption: "Trocas ao vivo, das mais antigas para as mais novas",
        columns: {
            time: "Hora",
            method: "Método",
            target: "Caminho",
            status: "Status",
            backend: "Backend",
            duration: "Duração",
            size: "Tamanho",
            kind: "Tipo",
        },
        goToEnd: "Ir para o fim",
    },
    tags: { proxy: "proxy", connection: "conexão", interrupted: "interrompida", abandoned: "abandonada pelo cliente" },
    noTraffic: "Nenhuma troca ainda. Faça uma requisição ao frevo para vê-la aqui:",
    cleared: "Lista limpa. As trocas novas aparecem aqui.",
    noMatch: "Nenhuma troca com estes filtros.",
};
