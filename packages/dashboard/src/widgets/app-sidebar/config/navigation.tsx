import { LayoutGrid, Umbrella } from "lucide-react";

import { ROUTE_PATH } from "../../../shared/config";
import type { SidebarBrand, SidebarItem } from "../../../shared/ui/sidebar";

// A sombrinha do frevo, a dança, como marca.
export const FREVO_BRAND: SidebarBrand = {
    icon: <Umbrella />,
    title: "frevo",
    subtitle: "proxy local",
};

// Só as telas que já existem: um item entra no menu junto com a tela dele, e nunca leva a uma rota vazia.
export const NAVIGATION_ITEMS: readonly SidebarItem[] = [
    { path: ROUTE_PATH.OVERVIEW, label: "Visão geral", icon: <LayoutGrid /> },
];
