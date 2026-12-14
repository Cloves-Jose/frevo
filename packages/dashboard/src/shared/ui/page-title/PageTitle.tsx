import type { ReactNode } from "react";

interface PageTitleProps {
    title: string;
    subtitle: ReactNode;
}

// O título de uma tela (o único <h1> dela) e, embaixo, uma frase sobre o que ela mostra.
export function PageTitle({ title, subtitle }: Readonly<PageTitleProps>) {
    return (
        <header className="pb-4">
            <h1 className="text-heading-1 text-ink">{title}</h1>
            <p className="text-body-sm text-ink-muted">{subtitle}</p>
        </header>
    );
}
