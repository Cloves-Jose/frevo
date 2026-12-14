import { selectConnectionStatus, useTrafficSelector } from "../../../entities/traffic";
import { joinClasses } from "../../../shared/lib";
import { SidebarNote } from "../../../shared/ui/sidebar";
import { CONNECTION_NOTES } from "../config/connection-notes";

// O estado da conexão com o frevo, que vale para o painel inteiro: "Reconectando" avisa que os números pararam.
export function ConnectionStatusNote() {
    const note = CONNECTION_NOTES[useTrafficSelector(selectConnectionStatus)];
    return <SidebarNote icon={<span className={joinClasses("size-2.5 rounded-full", note.dotClass)} />} label={note.label} />;
}
