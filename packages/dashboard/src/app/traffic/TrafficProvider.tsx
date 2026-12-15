import { useEffect, useState, type ReactNode } from "react";

import { TrafficConnection, TrafficConnectionContext } from "../../entities/traffic";
import { createDashboardApi } from "../../shared/api";

// Abre a conexão com o servidor do dashboard uma vez, enquanto o painel está montado, e a entrega às telas.
export function TrafficProvider({ children }: { children: ReactNode }) {
    const [connection] = useState(() => new TrafficConnection(createDashboardApi()));
    useEffect(() => {
        connection.start();
        return () => connection.stop();
    }, [connection]);
    useEffect(() => pauseWhileAway(connection), [connection]);
    return <TrafficConnectionContext value={connection}>{children}</TrafficConnectionContext>;
}

// O navegador mantém aberto o stream de uma página de onde a pessoa saiu, e só abre seis conexões por servidor: depois
// de seis navegações completas na mesma aba, a próxima esperaria para sempre. Na volta pelo histórico, a página pode
// reaparecer sem ser montada de novo, e a conexão recomeça.
function pauseWhileAway(connection: TrafficConnection): () => void {
    const pause = () => connection.stop();
    const resume = () => connection.start();
    window.addEventListener("pagehide", pause);
    window.addEventListener("pageshow", resume);
    return () => {
        window.removeEventListener("pagehide", pause);
        window.removeEventListener("pageshow", resume);
    };
}
