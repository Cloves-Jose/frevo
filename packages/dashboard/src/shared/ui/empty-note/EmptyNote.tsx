import type { ReactNode } from "react";

// O que uma tela ou um painel mostra quando ainda não tem o que mostrar.
export function EmptyNote({ children }: Readonly<{ children: ReactNode }>) {
    return <p className="text-body-sm text-ink-muted">{children}</p>;
}
