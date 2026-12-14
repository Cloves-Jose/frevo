import { createContext, useContext, useSyncExternalStore } from "react";

import type { TrafficConnection } from "./traffic-connection";
import type { TrafficState } from "./traffic-state";

// A conexão aberta uma vez para o painel inteiro, entregue pelo provider do app.
export const TrafficConnectionContext = createContext<TrafficConnection | undefined>(undefined);

// Uma parte do tráfego; o componente só redesenha quando ela muda. O seletor devolve o que já está no estado, sem
// montar um objeto novo: o React compara pela referência, e um objeto novo a cada leitura redesenharia sem parar.
export function useTrafficSelector<Selected>(select: (state: TrafficState) => Selected): Selected {
    const connection = useContext(TrafficConnectionContext);
    if (connection === undefined) {
        throw new Error("useTrafficSelector só funciona dentro do TrafficProvider");
    }
    return useSyncExternalStore(connection.subscribe, () => select(connection.getState()));
}
