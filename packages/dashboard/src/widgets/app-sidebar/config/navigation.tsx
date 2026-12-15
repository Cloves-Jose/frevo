import { Activity, LayoutGrid } from "lucide-react";

import { ROUTE_PATH } from "../../../shared/config";
import type { SidebarBrand, SidebarItem } from "../../../shared/ui/sidebar";

export const FREVO_BRAND: SidebarBrand = {
    title: "",
    subtitle: "",
};

// Só as telas que já existem: um item entra no menu junto com a tela dele, e nunca leva a uma rota vazia.
export const NAVIGATION_ITEMS: readonly SidebarItem[] = [
    { path: ROUTE_PATH.OVERVIEW, label: "Visão geral", icon: <LayoutGrid /> },
    { path: ROUTE_PATH.TRAFFIC, label: "Tráfego ao vivo", icon: <Activity /> },
];
