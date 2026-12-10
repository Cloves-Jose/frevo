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
    return <TrafficConnectionContext value={connection}>{children}</TrafficConnectionContext>;
}
