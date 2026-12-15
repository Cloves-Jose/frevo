import type { ReactNode } from "react";

import { PageTitle, type PageTitleProps } from "../page-title";

interface PageLayoutProps extends PageTitleProps {
    children: ReactNode;
}

// Uma tela com o título parado em cima e o conteúdo rolando embaixo, por dentro da moldura: o título continua à vista,
// e a barra de rolagem fica junto do que rola, e não na borda da janela. O relative prende nessa área os textos só para o
// leitor de tela, que são absolutos: sem ele, os que estão além da dobra esticariam a página inteira.
export function PageLayout({ children, ...title }: Readonly<PageLayoutProps>) {
    return (
        <div className="flex min-h-0 flex-1 flex-col">
            <PageTitle {...title} />
            <div className="relative min-h-0 flex-1 overflow-y-auto pr-2 scrollbar-panel">{children}</div>
        </div>
    );
}
