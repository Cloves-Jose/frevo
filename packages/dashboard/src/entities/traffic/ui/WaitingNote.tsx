import { useMessages } from "../../../shared/i18n";
import { EmptyNote } from "../../../shared/ui/empty-note";
import { TRAFFIC_MESSAGES } from "../i18n";

// No lugar de um painel que ainda não recebeu o primeiro snapshot.
export function WaitingNote() {
    return <EmptyNote>{useMessages(TRAFFIC_MESSAGES).waitingForFrevo}</EmptyNote>;
}
