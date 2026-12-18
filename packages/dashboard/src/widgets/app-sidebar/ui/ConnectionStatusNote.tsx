import { selectConnectionStatus, useTrafficSelector } from "../../../entities/traffic";
import { useMessages } from "../../../shared/i18n";
import { joinClasses } from "../../../shared/lib";
import { SidebarNote } from "../../../shared/ui/sidebar";
import { CONNECTION_DOT_CLASSES } from "../config/connection-dots";
import { APP_SIDEBAR_MESSAGES } from "../i18n/messages";

// O estado da conexão com o frevo, que vale para o painel inteiro: "Reconectando" avisa que os números pararam.
export function ConnectionStatusNote() {
    const status = useTrafficSelector(selectConnectionStatus);
    const { connection } = useMessages(APP_SIDEBAR_MESSAGES);
    const dot = <span className={joinClasses("size-2.5 rounded-full", CONNECTION_DOT_CLASSES[status])} />;
    return <SidebarNote icon={dot} label={connection[status]} />;
}
