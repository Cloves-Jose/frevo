import { Outlet } from "react-router";

import { LanguageSelect } from "../../features/language-switch";
import { ThemeToggle } from "../../features/theme-switch";
import { AppSidebar } from "../../widgets/app-sidebar";
import { ScreenFrame } from "./ScreenFrame";

// A moldura de todas as telas: a sidebar à esquerda, ao lado a tela da rota atual num painel da altura da janela (quem
// rola é o conteúdo da tela, por dentro dele), e a escolha do idioma e a troca de tema fixas no canto superior direito,
// na altura das ações do título.
export function AppLayout() {
    return (
        <div className="flex h-screen">
            <AppSidebar />
            <main className="min-h-0 w-full overflow-hidden">
                <ScreenFrame>
                    <Outlet />
                </ScreenFrame>
            </main>
            <div className="fixed top-8 right-4 z-50 flex items-center gap-2">
                <LanguageSelect />
                <ThemeToggle />
            </div>
        </div>
    );
}
