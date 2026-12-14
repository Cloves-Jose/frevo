import type { ReactNode } from "react";
import { useLocation } from "react-router";

// Cada nível repassa a altura ao de dentro (flex-1 com min-h-0): assim a moldura tem a altura da janela, e quem rola é
// o conteúdo da tela, e não a página inteira.
const ENTRANCE_CLASSES =
    "flex min-h-0 flex-1 flex-col overflow-hidden animate-in fade-in slide-in-from-bottom-2 duration-700 motion-reduce:animate-none";

// O painel em volta de cada tela, com borda e sem sombra (a separação vem da borda). A tela entra com uma animação a
// cada troca de rota: a chave pelo caminho remonta o conteúdo, e quem pediu menos movimento ao sistema não a vê.
export function ScreenFrame({ children }: Readonly<{ children: ReactNode }>) {
    const { pathname } = useLocation();
    return (
        <div className="flex h-full flex-col py-2 pr-1">
            <div className="flex min-h-0 flex-1 flex-col rounded-lg border p-6">
                <div key={pathname} className={ENTRANCE_CLASSES}>
                    {children}
                </div>
            </div>
        </div>
    );
}
