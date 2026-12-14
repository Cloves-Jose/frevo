export { EXCHANGE_KIND_LABELS } from "./config/exchange-kinds";
export { formatExchangeBytes, formatExchangeDuration } from "./lib/exchange-quantities";
export { requestLineOf, requestTargetOf } from "./lib/request-line";
export { applyStreamMessage, comesFromRestartedServer } from "./model/stream-messages";
export { RESYNC_DELAY_MS, TrafficConnection } from "./model/traffic-connection";
export { TrafficConnectionContext, useTrafficState } from "./model/traffic-context";
export {
    CONNECTION_STATUS,
    INITIAL_TRAFFIC_STATE,
    trafficFromSnapshot,
    type ConnectionStatus,
    type TrafficData,
    type TrafficState,
} from "./model/traffic-state";
