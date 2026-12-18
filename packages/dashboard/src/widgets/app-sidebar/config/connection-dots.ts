import { CONNECTION_STATUS, type ConnectionStatus } from "../../../entities/traffic";

// O ponto ao lado do estado da conexão: a cor reforça, mas quem diz o estado é o texto.
export const CONNECTION_DOT_CLASSES: Readonly<Record<ConnectionStatus, string>> = {
    [CONNECTION_STATUS.CONNECTING]: "bg-ink-muted",
    [CONNECTION_STATUS.LIVE]: "bg-success",
    [CONNECTION_STATUS.RECONNECTING]: "bg-warning animate-pulse motion-reduce:animate-none",
};
