import { useMessages } from "../../../shared/i18n";
import { Sidebar } from "../../../shared/ui/sidebar";
import { describeNavigation, FREVO_BRAND } from "../config/navigation";
import { APP_SIDEBAR_MESSAGES } from "../i18n/messages";
import { ConnectionStatusNote } from "./ConnectionStatusNote";

// A sidebar do frevo: as telas do painel e, no rodapé, o estado da conexão.
export function AppSidebar() {
    const messages = useMessages(APP_SIDEBAR_MESSAGES);
    return <Sidebar label={messages.menu} brand={FREVO_BRAND} items={describeNavigation(messages)} footer={<ConnectionStatusNote />} />;
}
