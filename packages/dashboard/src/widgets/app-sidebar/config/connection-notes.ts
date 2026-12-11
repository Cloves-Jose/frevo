import { CONNECTION_STATUS, type ConnectionStatus } from "../../../entities/traffic";

export interface ConnectionNote {
    label: string;
    // O ponto ao lado do texto: a cor reforça, mas quem diz o estado é o texto.
    dotClass: string;
}

// O que o rodapé da sidebar mostra em cada estado da conexão com o frevo.
export const CONNECTION_NOTES: Readonly<Record<ConnectionStatus, ConnectionNote>> = {
    [CONNECTION_STATUS.CONNECTING]: { label: "Conectando", dotClass: "bg-slate-400" },
    [CONNECTION_STATUS.LIVE]: { label: "Ao vivo", dotClass: "bg-emerald-600" },
    [CONNECTION_STATUS.RECONNECTING]: { label: "Reconectando", dotClass: "bg-amber-500 animate-pulse motion-reduce:animate-none" },
};
