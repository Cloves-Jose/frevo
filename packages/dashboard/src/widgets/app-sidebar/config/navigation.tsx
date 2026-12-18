import { Activity, LayoutGrid } from "lucide-react";

import { ROUTE_PATH } from "../../../shared/config";
import type { SidebarBrand, SidebarItem } from "../../../shared/ui/sidebar";
import type { AppSidebarMessages } from "../i18n/messages";

export const FREVO_BRAND: SidebarBrand = {
    title: "",
    subtitle: "",
};

// Só as telas que já existem: um item entra no menu junto com a tela dele, e nunca leva a uma rota vazia.
export function describeNavigation({ overview, traffic }: AppSidebarMessages): readonly SidebarItem[] {
    return [
        { path: ROUTE_PATH.OVERVIEW, label: overview, icon: <LayoutGrid /> },
        { path: ROUTE_PATH.TRAFFIC, label: traffic, icon: <Activity /> },
    ];
}
