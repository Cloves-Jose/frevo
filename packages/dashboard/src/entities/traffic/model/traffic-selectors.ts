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
