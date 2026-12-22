import type { ReactNode } from "react";

export interface PageTitleProps {
    title: ReactNode;
    subtitle: ReactNode;
    // O caminho até a tela, em cima do título, quando ela fica dentro de outra.
    breadcrumb?: ReactNode;
    // O que a tela deixa fazer com tudo o que ela mostra, à direita do título.
    actions?: ReactNode;
}

// À esquerda do canto da janela, onde ficam o idioma e a troca de tema; na linha de baixo, quando não cabem ao lado.
const ACTIONS_CLASSES = "mr-50 ml-auto shrink-0";
// O título encolhe até esta largura; abaixo dela, as ações descem para a linha de baixo, em vez de espremê-lo.
const TITLE_CLASSES = "min-w-80 flex-1";

// O título de uma tela (o único <h1> dela) e, embaixo, uma frase sobre o que ela mostra.
export function PageTitle({ title, subtitle, breadcrumb, actions }: Readonly<PageTitleProps>) {
    return (
        <header className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3 pb-4">
            <div className={TITLE_CLASSES}>
                {breadcrumb}
                <h1 className="text-heading-1 text-ink">{title}</h1>
                <p className="text-body-sm text-ink-muted">{subtitle}</p>
            </div>
            {actions !== undefined && <div className={ACTIONS_CLASSES}>{actions}</div>}
        </header>
    );
}
