import { LOCALE, type Localized } from "../../../shared/i18n";

interface NotFoundMessages {
    title: string;
    explanation: string;
    backToOverview: string;
}

export const NOT_FOUND_MESSAGES: Localized<NotFoundMessages> = {
    [LOCALE.PT_BR]: {
        title: "Página não encontrada",
        explanation: "O painel não tem uma tela neste endereço.",
        backToOverview: "Voltar para a visão geral",
    },
    [LOCALE.EN]: {
        title: "Page not found",
        explanation: "The dashboard has no screen at this address.",
        backToOverview: "Back to the overview",
    },
    [LOCALE.ES]: {
        title: "Página no encontrada",
        explanation: "El panel no tiene una pantalla en esta dirección.",
        backToOverview: "Volver a la vista general",
    },
};
