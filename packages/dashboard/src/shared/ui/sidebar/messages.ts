import { LOCALE, type Localized } from "../../i18n";

interface SidebarMessages {
    expand: string;
    collapse: string;
}

export const SIDEBAR_MESSAGES: Localized<SidebarMessages> = {
    [LOCALE.PT_BR]: { expand: "Expandir menu", collapse: "Recolher menu" },
    [LOCALE.EN]: { expand: "Expand menu", collapse: "Collapse menu" },
    [LOCALE.ES]: { expand: "Expandir menú", collapse: "Contraer menú" },
};
