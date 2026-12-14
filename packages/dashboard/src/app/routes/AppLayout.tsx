import { Outlet } from "react-router";

import { ThemeToggle } from "../../features/theme-switch";
import { AppSidebar } from "../../widgets/app-sidebar";
import { ScreenFrame } from "./ScreenFrame";

// A moldura de todas as telas: a sidebar à esquerda, ao lado a tela da rota atual num painel, que rola sozinha, e a
// troca de tema fixa no canto superior direito.
export function AppLayout() {
    return (
        <div className="flex h-screen">
            <AppSidebar />
            <main className="min-h-0 w-full overflow-y-auto">
                <ScreenFrame>
                    <Outlet />
                </ScreenFrame>
            </main>
            <div className="fixed top-5 right-4 z-50">
                <ThemeToggle />
            </div>
        </div>
    );
}
