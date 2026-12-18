import type { ReactNode } from "react";

export interface PageTitleProps {
    title: ReactNode;
    subtitle: ReactNode;
    // O caminho até a tela, em cima do título, quando ela fica dentro de outra.
    breadcrumb?: ReactNode;
    // O que a tela deixa fazer com tudo o que ela mostra, à direita do título.
    actions?: ReactNode;
}

// À esquerda do canto da janela, onde ficam o idioma e a troca de tema.
const ACTIONS_CLASSES = "mr-50 shrink-0";

// O título de uma tela (o único <h1> dela) e, embaixo, uma frase sobre o que ela mostra.
export function PageTitle({ title, subtitle, breadcrumb, actions }: Readonly<PageTitleProps>) {
    return (
        <header className="flex items-start justify-between gap-6 pb-4">
            <div className="min-w-0">
                {breadcrumb}
                <h1 className="text-heading-1 text-ink">{title}</h1>
                <p className="text-body-sm text-ink-muted">{subtitle}</p>
            </div>
            {actions !== undefined && <div className={ACTIONS_CLASSES}>{actions}</div>}
        </header>
    );
}
