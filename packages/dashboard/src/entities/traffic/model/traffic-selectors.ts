import type { ExchangeEvent } from "@frevo/events";

import type { TrafficState } from "./traffic-state";

// As partes do tráfego que as telas leem, cada uma pelo useTrafficSelector. Todas, menos a conexão e a última falha,
// são ausentes antes do primeiro snapshot.
export const selectConnectionStatus = (state: TrafficState) => state.connection;
export const selectHasSnapshot = (state: TrafficState) => state.traffic !== undefined;
export const selectConfiguration = (state: TrafficState) => state.traffic?.config;
export const selectBackends = (state: TrafficState) => state.traffic?.backends;
export const selectMetrics = (state: TrafficState) => state.traffic?.metrics;
export const selectExchanges = (state: TrafficState) => state.traffic?.exchanges;
// Ausente também quando nenhuma troca falhou: quem precisa distinguir os dois casos lê o selectHasSnapshot.
export const selectLastFailure = (state: TrafficState) => state.traffic?.lastFailure;

// Uma troca pelo id, entre as guardadas ou na última falha, que o servidor mantém mesmo depois de ela sair das outras.
export function selectExchangeById(id: string): (state: TrafficState) => ExchangeEvent | undefined {
    return (state) => selectExchanges(state)?.find((exchange) => exchange.id === id) ?? lastFailureWithId(state, id);
}

function lastFailureWithId(state: TrafficState, id: string): ExchangeEvent | undefined {
    const lastFailure = selectLastFailure(state);
    return lastFailure?.id === id ? lastFailure : undefined;
}
