import type { ReactNode } from "react";

import { PageTitle } from "../page-title";

interface PageLayoutProps {
    title: string;
    subtitle: ReactNode;
    children: ReactNode;
}

// Uma tela com o título parado em cima e o conteúdo rolando embaixo, por dentro da moldura: o título continua à vista,
// e a barra de rolagem fica junto do que rola, e não na borda da janela.
export function PageLayout({ title, subtitle, children }: Readonly<PageLayoutProps>) {
    return (
        <div className="flex min-h-0 flex-1 flex-col">
            <PageTitle title={title} subtitle={subtitle} />
            <div className="min-h-0 flex-1 overflow-y-auto pr-2 scrollbar-panel">{children}</div>
        </div>
    );
}
