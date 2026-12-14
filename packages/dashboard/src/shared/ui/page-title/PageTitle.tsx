import type { ReactNode } from "react";

interface PageTitleProps {
    title: string;
    subtitle: ReactNode;
    // O que a tela deixa fazer com tudo o que ela mostra, à direita do título.
    actions?: ReactNode;
}

// O título de uma tela (o único <h1> dela) e, embaixo, uma frase sobre o que ela mostra.
export function PageTitle({ title, subtitle, actions }: Readonly<PageTitleProps>) {
    return (
        <header className="flex items-start justify-between gap-6 pb-4">
            <div>
                <h1 className="text-heading-1 text-ink">{title}</h1>
                <p className="text-body-sm text-ink-muted">{subtitle}</p>
            </div>
            {actions}
        </header>
    );
}
