import { createContext, useContext, useSyncExternalStore } from "react";

import type { TrafficConnection } from "./traffic-connection";
import type { TrafficState } from "./traffic-state";

// A conexão aberta uma vez para o painel inteiro, entregue pelo provider do app.
export const TrafficConnectionContext = createContext<TrafficConnection | undefined>(undefined);

// O tráfego mais novo; o componente que o lê redesenha a cada mudança.
export function useTrafficState(): TrafficState {
    const connection = useContext(TrafficConnectionContext);
    if (connection === undefined) {
        throw new Error("useTrafficState só funciona dentro do TrafficProvider");
    }
    return useSyncExternalStore(connection.subscribe, connection.getState);
}
