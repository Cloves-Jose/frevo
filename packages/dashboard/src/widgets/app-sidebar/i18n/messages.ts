import { CONNECTION_STATUS, type ConnectionStatus } from "../../../entities/traffic";
import { LOCALE, type Localized } from "../../../shared/i18n";

export interface AppSidebarMessages {
    menu: string;
    overview: string;
    traffic: string;
    // O estado da conexão com o frevo, no rodapé.
    connection: Readonly<Record<ConnectionStatus, string>>;
}

export const APP_SIDEBAR_MESSAGES: Localized<AppSidebarMessages> = {
    [LOCALE.PT_BR]: {
        menu: "Menu do painel",
        overview: "Visão geral",
        traffic: "Tráfego ao vivo",
        connection: {
            [CONNECTION_STATUS.CONNECTING]: "Conectando",
            [CONNECTION_STATUS.LIVE]: "Ao vivo",
            [CONNECTION_STATUS.RECONNECTING]: "Reconectando",
        },
    },
    [LOCALE.EN]: {
        menu: "Dashboard menu",
        overview: "Overview",
        traffic: "Live traffic",
        connection: {
            [CONNECTION_STATUS.CONNECTING]: "Connecting",
            [CONNECTION_STATUS.LIVE]: "Live",
            [CONNECTION_STATUS.RECONNECTING]: "Reconnecting",
        },
    },
    [LOCALE.ES]: {
        menu: "Menú del panel",
        overview: "Vista general",
        traffic: "Tráfico en vivo",
        connection: {
            [CONNECTION_STATUS.CONNECTING]: "Conectando",
            [CONNECTION_STATUS.LIVE]: "En vivo",
            [CONNECTION_STATUS.RECONNECTING]: "Reconectando",
        },
    },
};
