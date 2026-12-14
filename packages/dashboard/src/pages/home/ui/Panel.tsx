import { useId, type ReactNode } from "react";

interface PanelProps {
    title: string;
    children: ReactNode;
}

// Um painel da visão geral: uma região com título, que o leitor de tela anuncia pelo nome e deixa saltar até ela.
export function Panel({ title, children }: Readonly<PanelProps>) {
    const titleId = useId();
    return (
        <section aria-labelledby={titleId} className="rounded-lg border bg-surface p-4">
            <h2 id={titleId} className="pb-3 text-heading-2 text-ink">
                {title}
            </h2>
            {children}
        </section>
    );
}

// O que um painel mostra quando ainda não tem o que mostrar.
export function EmptyNote({ children }: Readonly<{ children: ReactNode }>) {
    return <p className="text-body-sm text-ink-muted">{children}</p>;
}
