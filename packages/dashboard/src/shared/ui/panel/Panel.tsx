import { useId, type ReactNode } from "react";

interface PanelProps {
    title: string;
    // Uma nota curta à direita do título.
    aside?: ReactNode;
    children: ReactNode;
}

// Um painel de uma tela: uma região com título, que o leitor de tela anuncia pelo nome e deixa saltar até ela.
export function Panel({ title, aside, children }: Readonly<PanelProps>) {
    const titleId = useId();
    return (
        <section aria-labelledby={titleId} className="min-w-0 rounded-lg border bg-surface p-4">
            <div className="flex items-baseline justify-between gap-4 pb-3">
                <h2 id={titleId} className="text-heading-2 text-ink">
                    {title}
                </h2>
                {aside !== undefined && <p className="text-body-sm text-ink-muted">{aside}</p>}
            </div>
            {children}
        </section>
    );
}
