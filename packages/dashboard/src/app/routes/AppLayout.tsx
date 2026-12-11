import { Outlet } from "react-router";

// A moldura de todas as telas: a tela da rota atual aparece no Outlet e rola sozinha.
export function AppLayout() {
    return (
        <div className="flex h-screen">
            <main className="min-h-0 w-full overflow-y-auto">
                <Outlet />
            </main>
        </div>
    );
}
