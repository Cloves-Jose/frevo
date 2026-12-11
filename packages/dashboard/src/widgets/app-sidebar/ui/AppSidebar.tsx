import { Sidebar } from "../../../shared/ui/sidebar";
import { FREVO_BRAND, NAVIGATION_ITEMS } from "../config/navigation";
import { ConnectionStatusNote } from "./ConnectionStatusNote";

// A sidebar do frevo: as telas do painel e, no rodapé, o estado da conexão.
export function AppSidebar() {
    return <Sidebar label="Menu do painel" brand={FREVO_BRAND} items={NAVIGATION_ITEMS} footer={<ConnectionStatusNote />} />;
}
