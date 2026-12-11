import { Outlet } from "react-router";

import { AppSidebar } from "../../widgets/app-sidebar";

// A moldura de todas as telas: a sidebar à esquerda e, ao lado, a tela da rota atual, que rola sozinha.
export function AppLayout() {
    return (
        <div className="flex h-screen">
            <AppSidebar />
            <main className="min-h-0 w-full overflow-y-auto">
                <Outlet />
            </main>
        </div>
    );
}
